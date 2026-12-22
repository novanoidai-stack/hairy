// Acceso a datos de la pantalla de Stock. Las RPC devuelven { ok, error } en vez de lanzar: aqui se
// convierte en una excepcion para que ninguna pantalla se trague un "Stock insuficiente".
import { supabase } from '@/lib/supabase';
import { reportarError } from '@/lib/reportarError';
import type { UnidadMedida } from './escandallo';
import type { ConsumoCita, MovimientoStock, ProductoStock } from './stock';

const LOTE = 1000;

/** El nombre no se repite en el negocio, y uno dado de baja lo sigue ocupando sin que se vea en el catalogo. */
const esNombreRepetido = (e: { code?: string; message?: string } | null) => e?.code === '23505' && !!e.message?.includes('nombre');
const NOMBRE_REPETIDO = 'Ya hay un producto con ese nombre, quizá dado de baja. Ponle otro.';

function comprobar<T extends { ok?: boolean; error?: string }>(data: T | null, error: unknown, porDefecto: string): T {
  if (error) {
    reportarError(error, { origen: 'app', tipo: 'operativo' });
    throw error;
  }
  if (!data?.ok) throw new Error(data?.error || porDefecto);
  return data;
}

/** Tambien los dados de baja: sus salidas siguen contando en el mes en que se gastaron. */
export async function cargarProductos(): Promise<ProductoStock[]> {
  const { data, error } = await supabase.rpc('obtener_inventario', { p_solo_activos: false, p_categoria: null });
  return (comprobar(data, error, 'No se ha podido cargar el stock.').productos ?? []) as ProductoStock[];
}

export async function cargarMovimientos(desdeISO: string): Promise<MovimientoStock[]> {
  const { data, error } = await supabase.rpc('obtener_movimientos_inventario', { p_desde: desdeISO, p_limit: 50000 });
  return (comprobar(data, error, 'No se han podido cargar los movimientos.').movimientos ?? []) as MovimientoStock[];
}

export async function cargarMovimientosProducto(productoId: string): Promise<MovimientoStock[]> {
  const { data, error } = await supabase.rpc('obtener_movimientos_inventario', { p_producto_id: productoId, p_limit: 100 });
  const movimientos = (comprobar(data, error, 'No se han podido cargar los movimientos.').movimientos ?? []) as MovimientoStock[];
  return movimientos.slice(0, 100);
}

/** Por lotes: una consulta sin rango se corta en 1000 filas sin avisar. */
export async function cargarConsumos(negocioId: string, desdeISO: string): Promise<ConsumoCita[]> {
  const filas: ConsumoCita[] = [];
  for (let desde = 0; ; desde += LOTE) {
    const { data, error } = await supabase
      .from('cita_consumos')
      .select('producto_id, cantidad, coste_micros, created_at')
      .eq('negocio_id', negocioId)
      .gte('created_at', desdeISO)
      .order('created_at')
      .range(desde, desde + LOTE - 1);
    if (error) {
      reportarError(error, { origen: 'app', tipo: 'operativo' });
      throw error;
    }
    filas.push(...((data ?? []) as ConsumoCita[]));
    if (!data || data.length < LOTE) return filas;
  }
}

export async function moverStock(m: {
  productoId: string; tipo: 'entrada' | 'salida' | 'ajuste'; unidades: number; motivo?: string | null; notas?: string | null;
}): Promise<{ stock_anterior: number; stock_nuevo: number }> {
  const { data, error } = await supabase.rpc('registrar_movimiento_inventario', {
    p_producto_id: m.productoId, p_tipo: m.tipo, p_unidades: m.unidades,
    p_motivo: m.motivo || null, p_notas: m.notas || null,
  });
  return comprobar(data, error, 'No se ha podido apuntar el movimiento.');
}

export interface DatosProducto {
  nombre: string;
  descripcion: string | null;
  categoria: string;
  precio_cents: number;
  iva_porcentaje: number;
  stock_minimo: number;
  codigo_barras: string | null;
  proveedor: string | null;
}

export async function crearProducto(d: DatosProducto & { inicial: number; ubicacion: string | null; imagen?: string | null }): Promise<string> {
  const { data, error } = await supabase.rpc('crear_producto', {
    p_nombre: d.nombre, p_descripcion: d.descripcion, p_categoria: d.categoria, p_precio_cents: d.precio_cents,
    p_iva_porcentaje: d.iva_porcentaje, p_stock_minimo: d.stock_minimo, p_codigo_barras: d.codigo_barras, p_imagen_url: d.imagen ?? null,
    p_proveedor: d.proveedor, p_inicial_unidades: d.inicial, p_ubicacion: d.ubicacion,
  });
  if (esNombreRepetido(error)) throw new Error(NOMBRE_REPETIDO);
  return comprobar(data, error, 'No se ha podido crear el producto.').producto_id as string;
}

export async function guardarDatosProducto(negocioId: string, id: string, d: DatosProducto, ubicacion: string | null): Promise<void> {
  const { error } = await supabase.from('productos').update(d).eq('id', id).eq('negocio_id', negocioId);
  if (esNombreRepetido(error)) throw new Error(NOMBRE_REPETIDO);
  if (error) {
    reportarError(error, { origen: 'app', tipo: 'operativo' });
    throw error;
  }
  // La ubicacion vive en inventario, y un producto creado sin existencias aun no tiene fila.
  const { error: errUbi } = await supabase
    .from('inventario')
    .upsert({ negocio_id: negocioId, producto_id: id, ubicacion }, { onConflict: 'negocio_id,producto_id' });
  if (errUbi) {
    reportarError(errUbi, { origen: 'app', tipo: 'operativo' });
    throw errUbi;
  }
}

export async function guardarMedida(id: string, unidad: UnidadMedida, capacidad: number | null, costeCents: number | null): Promise<void> {
  const { data, error } = await supabase.rpc('actualizar_medida_producto', {
    p_producto_id: id, p_unidad_medida: unidad, p_capacidad_envase: capacidad, p_coste_envase_cents: costeCents,
  });
  comprobar(data, error, 'No se ha podido guardar.');
}

export async function darDeBajaProducto(id: string): Promise<void> {
  const { data, error } = await supabase.rpc('eliminar_producto', { p_producto_id: id });
  comprobar(data, error, 'No se ha podido dar de baja.');
}

export async function editarEnBloque(
  negocioId: string, ids: string[],
  cambios: Partial<Pick<DatosProducto, 'proveedor' | 'categoria' | 'stock_minimo'>>,
): Promise<void> {
  for (let i = 0; i < ids.length; i += 200) {
    const { error } = await supabase.from('productos').update(cambios).eq('negocio_id', negocioId).in('id', ids.slice(i, i + 200));
    if (error) {
      reportarError(error, { origen: 'app', tipo: 'operativo' });
      throw error;
    }
  }
}
