// La tienda contra la base de datos. Las llamadas de tienda_* no lanzan: devuelven { error: 'codigo' }.
// Aqui se convierte en un fallo con su frase, para que ninguna pantalla lo de por bueno.
import { IS_DEMO_MODE, supabase } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import { crearProducto } from '@/lib/inventario/datos';
import type { MarcaNegocio } from '@/lib/negocio/enlaces';
import { fijarMiNegocio } from '@/lib/negocio/miNegocio';
import type { Apartado } from './apartados';
import { BUCKET, rutaDeFoto, rutaPropia } from './fotos';
import { almacen, apuntarCobrado, cobradosSinCerrar } from './recordado';
import type { Puertos } from './subida';

export interface AjustesTienda { abierta: boolean; nombre: string; nota: string | null; dias: number; por_persona: number }

export interface PanelTienda {
  ajustes: AjustesTienda;
  marca: MarcaNegocio | null;
  en_la_web: number;
  apartados: Apartado[];
  ultimos: Apartado[];
}

export class ErrorTienda extends Error {
  constructor(readonly codigo: string, mensaje: string) { super(mensaje); }
}

const FRASES: Record<string, string> = {
  plan: 'La tienda va con el plan Estudio.',
  sin_portal: 'Tu portal está apagado. Enciéndelo y vuelve a abrir la tienda.',
  valor: 'Algún dato no vale. Revísalo y guárdalo otra vez.',
  apartado: 'Ese apartado ya no existe.',
  cobro: 'El cobro está en Caja, pero no se ha podido enlazar con el apartado.',
  vendido: 'Ya estaba cobrado.',
  soltado: 'Ya lo habían soltado: está otra vez a la venta.',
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
    throw new ErrorTienda(codigo, FRASES[codigo] ?? 'No se ha podido hacer. Recarga la página y prueba otra vez.');
  }
  return data as T;
}

/** Falla la red y no el servidor: no se sabe si llego a hacerse. */
export function esDeRed(e: unknown): boolean {
  const x = e as { code?: unknown; message?: unknown } | null;
  return x?.code === '' || /Failed to fetch|NetworkError|Load failed|fetch failed|sin_respuesta/i.test(String(x?.message ?? ''));
}

/** Una peticion colgada no puede dejar un boton girando para siempre. */
function conTope<T>(peticion: PromiseLike<T>, ms: number): Promise<T> {
  let reloj: ReturnType<typeof setTimeout>;
  return Promise.race([
    Promise.resolve(peticion),
    new Promise<never>((_, mal) => { reloj = setTimeout(() => mal(new Error('sin_respuesta')), ms); }),
  ]).finally(() => clearTimeout(reloj));
}

const frase = (e: unknown, porDefecto: string) => (String((e as Error)?.message) === 'sin_respuesta'
  ? 'La conexión va muy lenta y no ha llegado respuesta. Prueba otra vez.'
  : mensajeDeError(e, porDefecto));

// --- Apartados y ajustes ----------------------------------------------------------------------

export async function cargarTienda(negocioId: string): Promise<PanelTienda> {
  // Lo cobrado que no llego a cerrarse, antes de nada: si no, saldria como si siguiera esperando.
  await Promise.allSettled(Object.entries(cobradosSinCerrar(almacen(), negocioId)).map(([id, cobro]) => cerrarVendido(negocioId, id, cobro)));
  const { data, error } = await supabase.rpc('tienda_panel');
  const panel = abrir<PanelTienda>(data, error);
  fijarMiNegocio(negocioId, panel.marca);
  return panel;
}

export async function guardarTienda(negocioId: string, cambios: Partial<AjustesTienda>): Promise<PanelTienda> {
  const { data, error } = await supabase.rpc('tienda_guardar', { p_cambios: cambios });
  const panel = abrir<PanelTienda>(data, error);
  fijarMiNegocio(negocioId, panel.marca);
  return panel;
}

export async function cerrarApartado(id: string, como: 'soltado' | 'un_dia_mas'): Promise<Apartado | null> {
  const { data, error } = await supabase.rpc('tienda_cerrar', { p_id: id, p_como: como });
  try { return abrir<Apartado>(data, error); } catch (e) {
    // Un segundo toque, o un reintento de lo que si llego: ya esta como se queria.
    if (e instanceof ErrorTienda && e.codigo === como) return null;
    throw e;
  }
}

/** El dinero ya esta en caja: se apunta antes de llamar, y no se olvida hasta que el servidor contesta. */
export async function cerrarVendido(negocioId: string, id: string, cobro: string): Promise<void> {
  apuntarCobrado(almacen(), negocioId, id, cobro);
  try {
    const { data, error } = await supabase.rpc('tienda_cerrar', { p_id: id, p_como: 'vendido', p_cobro_id: cobro });
    abrir(data, error);
  } catch (e) {
    if (esDeRed(e)) throw e;
    apuntarCobrado(almacen(), negocioId, id, null);
    if (!(e instanceof ErrorTienda && e.codigo === 'vendido')) throw e;
    return;
  }
  apuntarCobrado(almacen(), negocioId, id, null);
}

export const cobradosAqui = (negocioId: string) => cobradosSinCerrar(almacen(), negocioId);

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
    mensaje: (e) => frase(e, 'No se ha podido guardar. Prueba otra vez.'),
  };
}

export const fraseDeFallo = frase;
