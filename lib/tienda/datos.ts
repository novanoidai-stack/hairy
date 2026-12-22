// La tienda contra la base de datos. Las llamadas de tienda_* no lanzan: devuelven { error: 'codigo' }.
// Aqui se convierte en un fallo con su frase, para que ninguna pantalla lo de por bueno.
import { IS_DEMO_MODE, supabase } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import { crearProducto } from '@/lib/inventario/datos';
import type { MarcaNegocio } from '@/lib/negocio/enlaces';
import { fijarMiNegocio } from '@/lib/negocio/miNegocio';
import { llevadas, type Apartado } from './apartados';
import { BUCKET, rutaDeFoto, rutaPropia } from './fotos';
import { almacen, apuntarCobrado, cobradosSinCerrar, type CobroSinCerrar } from './recordado';
import { conTope, ErrorTienda, esDeRed, sinRespuesta } from './respuesta';
import type { Puertos } from './subida';

export interface AjustesTienda { abierta: boolean; nombre: string; nota: string | null; dias: number; por_persona: number }

export interface PanelTienda {
  ajustes: AjustesTienda;
  /** Se puede abrir desde la calle: la tienda abierta y el portal encendido. */
  viva: boolean;
  /** Null si el negocio aun no tiene portal. */
  marca: MarcaNegocio | null;
  /** Sin contar lo marcado que no sale: sin precio, o medido en ml o gramos. */
  en_la_web: number;
  apartados: Apartado[];
  ultimos: Apartado[];
}

const FRASES: Record<string, string> = {
  plan: 'La tienda va con el plan Estudio.',
  sin_portal: 'Tu portal está apagado. Enciéndelo y vuelve a abrir la tienda.',
  valor: 'Algún dato no vale. Revísalo y guárdalo otra vez.',
  apartado: 'Ese apartado ya no existe.',
  vendido: 'Ya estaba cobrado.',
  soltado: 'Ya lo habían soltado.',
  agotado: 'Ya no queda ninguna: se la ha llevado otra persona.',
};

/** Lo que devuelve una llamada de tienda_*, o su fallo. */
function abrir<T>(data: unknown, error: unknown): T {
  if (error) {
    reportarError(error, { origen: 'app', tipo: 'operativo' });
    throw error;
  }
  const r = data as { error?: string; estado?: string } | null;
  if (!r || r.error) {
    const codigo = r?.error === 'cerrado' ? r.estado ?? 'cerrado' : r?.error ?? 'vacio';
    if (!FRASES[codigo]) reportarError(new Error(`tienda: ${codigo}`), { origen: 'app', tipo: 'operativo' });
    throw new ErrorTienda(codigo, FRASES[codigo] ?? 'No se ha podido hacer. Recarga la página y prueba otra vez.');
  }
  return data as T;
}

export const fraseDeFallo = (e: unknown, porDefecto: string): string => (e instanceof ErrorTienda ? e.message
  : sinRespuesta(e) ? 'La conexión va muy lenta y no ha llegado respuesta. Prueba otra vez.'
    : mensajeDeError(e, porDefecto));

// --- Apartados y ajustes ----------------------------------------------------------------------

export async function cargarTienda(negocioId: string): Promise<PanelTienda> {
  // Lo cobrado que no llego a cerrarse, antes de nada: si no, saldria como si siguiera esperando.
  await cerrarPendientes(negocioId);
  const { data, error } = await supabase.rpc('tienda_panel');
  const panel = abrir<PanelTienda>(data, error);
  fijarMiNegocio(negocioId, panel.marca);
  return panel;
}

export async function guardarTienda(negocioId: string, cambios: Partial<AjustesTienda>): Promise<PanelTienda> {
  const { data, error } = await conTope(supabase.rpc('tienda_guardar', { p_cambios: cambios }));
  const panel = abrir<PanelTienda>(data, error);
  fijarMiNegocio(negocioId, panel.marca);
  return panel;
}

export async function cerrarApartado(id: string, como: 'soltado' | 'un_dia_mas'): Promise<Apartado | null> {
  const { data, error } = await conTope(supabase.rpc('tienda_cerrar', { p_id: id, p_como: como }));
  try { return abrir<Apartado>(data, error); } catch (e) {
    // Un segundo toque, o un reintento de lo que si llego: ya esta como se queria.
    if (e instanceof ErrorTienda && e.codigo === como) return null;
    throw e;
  }
}

/**
 * El dinero ya esta en caja: se apunta antes de llamar, y no se olvida hasta que la tienda contesta. Devuelve las unidades
 * que se ha llevado, o null si no se sabe. Sin ninguna, no se cierra: sigue esperando.
 */
export async function cerrarVendido(negocioId: string, id: string, c: CobroSinCerrar): Promise<number | null> {
  const caja = almacen();
  apuntarCobrado(caja, negocioId, id, c);
  try {
    const { data: lineas, error: sinLineas } = await conTope(supabase.from('cobro_lineas').select('ref_id, cantidad').eq('cobro_id', c.cobro));
    // Sin red se espera a saberlo. Con un no de la base de datos se da por entero: si no, no se cerraria nunca.
    if (sinLineas) {
      if (esDeRed(sinLineas)) throw sinLineas;
      reportarError(sinLineas, { origen: 'app', tipo: 'operativo' });
    }
    const lleva = llevadas(lineas ?? [], c.producto);
    if (lleva !== 0) {
      const { data, error } = await conTope(supabase.rpc('tienda_cerrar', { p_id: id, p_como: 'vendido', p_cobro_id: c.cobro }));
      abrir(data, error);
    }
    apuntarCobrado(caja, negocioId, id, null);
    return lleva;
  } catch (e) {
    // Solo un no lo da por terminado: con cualquier otro fallo sigue pendiente y se reintenta. Y que hay dos cobros no se
    // olvida hasta que alguien lo lee.
    if (e instanceof ErrorTienda) apuntarCobrado(caja, negocioId, id, e.codigo === 'vendido' ? { ...c, doble: true } : null);
    throw e;
  }
}

/** Lo que se cobro sin poder cerrarlo. No falla: lo que siga sin respuesta espera a la siguiente. */
export async function cerrarPendientes(negocioId: string): Promise<void> {
  await Promise.allSettled(Object.entries(cobradosAqui(negocioId)).filter(([, c]) => !c.doble).map(([id, c]) => cerrarVendido(negocioId, id, c)));
}

export const cobradosAqui = (negocioId: string) => cobradosSinCerrar(almacen(), negocioId);
export const olvidarCobrado = (negocioId: string, id: string) => apuntarCobrado(almacen(), negocioId, id, null);

// --- Que esta en la web -------------------------------------------------------------------------

export interface EnLaWeb { publicado: boolean; nota: string | null; foto: string | null }
export const FUERA_DE_LA_WEB: EnLaWeb = { publicado: false, nota: null, foto: null };

const LOTE = 1000;

/** Solo los que tienen algo: obtener_inventario no lo devuelve. Los demas son FUERA_DE_LA_WEB. */
export async function cargarEnLaWeb(negocioId: string): Promise<Map<string, EnLaWeb>> {
  const mapa = new Map<string, EnLaWeb>();
  for (let desde = 0; ; desde += LOTE) {
    const { data, error } = await supabase
      .from('productos')
      .select('id, escaparate, escaparate_nota, imagen_url')
      .eq('negocio_id', negocioId)
      .or('escaparate.is.true,escaparate_nota.not.is.null,imagen_url.not.is.null')
      .order('id')
      .range(desde, desde + LOTE - 1);
    if (error) {
      reportarError(error, { origen: 'app', tipo: 'operativo' });
      throw error;
    }
    for (const p of data ?? []) mapa.set(p.id, { publicado: !!p.escaparate, nota: p.escaparate_nota, foto: p.imagen_url });
    if (!data || data.length < LOTE) return mapa;
  }
}

async function cambiarProductos(negocioId: string, ids: string[], cambios: { escaparate?: boolean; escaparate_nota?: string | null; imagen_url?: string | null }): Promise<void> {
  for (let i = 0; i < ids.length; i += 200) {
    const tanda = ids.slice(i, i + 200);
    // Con `select` se sabe si ha tocado algo: una fila que los permisos no dejan ver no da error.
    const { data, error } = await conTope(
      supabase.from('productos').update(cambios).eq('negocio_id', negocioId).in('id', tanda).select('id'), 30_000);
    if (error) {
      reportarError(error, { origen: 'app', tipo: 'operativo' });
      throw error;
    }
    if ((data?.length ?? 0) < tanda.length) throw new Error('Ese producto ya no está en tu catálogo. Recarga la página.');
  }
}

export const ponerEnLaWeb = (negocioId: string, ids: string[], publicado: boolean) => cambiarProductos(negocioId, ids, { escaparate: publicado });
export const guardarNotaWeb = (negocioId: string, id: string, nota: string) => cambiarProductos(negocioId, [id], { escaparate_nota: nota.trim() || null });

// --- Fotos --------------------------------------------------------------------------------------

async function subir(negocioId: string, id: string, foto: Blob): Promise<string> {
  const ruta = rutaDeFoto(negocioId, id);
  // Con upsert, reintentar pisa el mismo fichero. El nombre no se reutiliza para otra foto: se puede
  // guardar un ano en el navegador de quien mira la tienda.
  const { error } = await conTope(
    supabase.storage.from(BUCKET).upload(ruta, foto, { contentType: 'image/jpeg', upsert: true, cacheControl: '31536000' }), 90_000);
  if (error) throw error;
  return supabase.storage.from(BUCKET).getPublicUrl(ruta).data.publicUrl;
}

async function borrar(negocioId: string, url: string | null): Promise<void> {
  const ruta = rutaPropia(url, negocioId);
  if (!ruta) return;
  // Si no se borra, sobra un fichero: no es motivo para decir que el cambio ha fallado.
  const { error } = await supabase.storage.from(BUCKET).remove([ruta]);
  if (error) reportarError(error, { origen: 'app', tipo: 'operativo' });
}

export async function cambiarFoto(negocioId: string, productoId: string, foto: Blob | null, anterior: string | null): Promise<string | null> {
  const url = foto ? await subir(negocioId, crypto.randomUUID(), foto) : null;
  try { await cambiarProductos(negocioId, [productoId], { imagen_url: url }); } catch (e) {
    await borrar(negocioId, url);
    throw e;
  }
  await borrar(negocioId, anterior);
  return url;
}

/** Los pasos de «Anadir a la tienda» contra la base de datos. `fotos`: las ya reducidas, por fila. */
export function puertosDeSubida(negocioId: string, fotos: ReadonlyMap<string, Blob>): Puertos {
  return {
    subirFoto: async (id) => {
      // La demo la abre cualquiera y su tienda es publica: ahi no se cuelgan fotos de nadie.
      if (IS_DEMO_MODE) return null;
      const foto = fotos.get(id);
      if (!foto) throw new Error('La foto ya no está. Quítala y elígela otra vez.');
      return subir(negocioId, id, foto);
    },
    buscarPorFoto: async (url) => {
      const { data, error } = await conTope(
        supabase.from('productos').select('id').eq('negocio_id', negocioId).eq('imagen_url', url).limit(1), 30_000);
      if (error) throw error;
      return data?.[0]?.id ?? null;
    },
    crear: (d) => conTope(crearProducto({
      nombre: d.nombre, descripcion: null, categoria: d.categoria || 'general', precio_cents: d.precioCents, iva_porcentaje: 21,
      // Sin minimo: de una pieza unica no hay que pedir mas, y vendida saldria siempre en «Lo que falta».
      stock_minimo: 0, codigo_barras: null, proveedor: null, inicial: d.unidades, ubicacion: null, imagen: d.foto,
    }), 30_000),
    publicar: (id) => ponerEnLaWeb(negocioId, [id], true),
    esDeRed,
    mensaje: (e) => fraseDeFallo(e, 'No se ha podido guardar. Prueba otra vez.'),
  };
}
