// Lo que la gente ha apartado en la web: en que orden se ensena, como se dice hasta cuando se guarda y
// como se encuentra por el codigo de cuatro letras que alguien ensena en el mostrador.
import type { AvisoItem } from '../avisosCategorias';

export interface Apartado {
  id: string;
  codigo: string;
  producto: string;
  producto_id: string | null;
  // De una unidad.
  precio_cents: number;
  unidades: number;
  hasta: string;
  estado: 'apartado' | 'vendido' | 'soltado' | 'caducado';
  nombre: string | null;
  telefono?: string | null;
  cliente_id: string | null;
  creado_en?: string;
  // Solo en los cerrados: cuando se cerro o caduco.
  cuando?: string;
}

const DIA_MS = 86_400_000;
const HORA = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });
const SEMANA = new Intl.DateTimeFormat('es-ES', { weekday: 'long' });
const FECHA = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long' });
const FECHA_CORTA = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric' });

/** Dias de calendario entre hoy y ese momento: 0 hoy, 1 manana, -1 ayer. */
export function diasHasta(iso: string, ahora: number): number {
  const d = new Date(iso);
  const h = new Date(ahora);
  return Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - new Date(h.getFullYear(), h.getMonth(), h.getDate()).getTime()) / DIA_MS);
}

/** «hoy a las 20:00», «mañana a las 20:00», «el viernes a las 20:00», «el 3 de enero a las 20:00». */
export function cuandoEs(iso: string, ahora: number): string {
  const d = new Date(iso);
  const dias = diasHasta(iso, ahora);
  const dia = dias === 0 ? 'hoy' : dias === 1 ? 'mañana' : dias === -1 ? 'ayer'
    : dias > 1 && dias < 7 ? `el ${SEMANA.format(d)}` : `el ${FECHA.format(d)}`;
  return `${dia} a las ${HORA.format(d)}`;
}

/** Lo mismo para una columna estrecha, detras de «hasta»: «hoy, 20:00», «mañana», «el vie 26». */
export function cuandoCorto(iso: string, ahora: number): string {
  const dias = diasHasta(iso, ahora);
  if (dias === 0) return `hoy, ${HORA.format(new Date(iso))}`;
  if (dias === 1) return 'mañana';
  return `el ${FECHA_CORTA.format(new Date(iso)).replace(',', '')}`;
}

export const importeDe = (a: Pick<Apartado, 'precio_cents' | 'unidades'>) => a.precio_cents * a.unidades;
export const queEs = (a: Pick<Apartado, 'producto' | 'unidades'>) => (a.unidades > 1 ? `${a.unidades} × ${a.producto}` : a.producto);

const caducado = (a: Apartado, ahora: number) => a.estado === 'caducado' || (a.estado === 'apartado' && Date.parse(a.hasta) <= ahora);

/**
 * Los que esperan, el que antes caduca primero, y los ya cerrados. Con la pagina abierta desde ayer hay
 * alguno que ha caducado aqui delante: pasa a los cerrados, que ya esta otra vez a la venta.
 */
export function repartir(apartados: Apartado[], ultimos: Apartado[], ahora: number): { esperan: Apartado[]; cerrados: Apartado[]; hoy: number } {
  const esperan = apartados.filter((a) => !caducado(a, ahora))
    .sort((a, b) => Date.parse(a.hasta) - Date.parse(b.hasta) || a.codigo.localeCompare(b.codigo));
  const cerrados = [
    ...apartados.filter((a) => caducado(a, ahora)).map((a) => ({ ...a, estado: 'caducado' as const, cuando: a.hasta })),
    ...ultimos.map((a) => (caducado(a, ahora) ? { ...a, estado: 'caducado' as const } : a)),
  ];
  return { esperan, cerrados, hoy: esperan.filter((a) => diasHasta(a.hasta, ahora) === 0).length };
}

/**
 * El panel con uno ya cambiado, sin esperar a volver a leerlo: cobrado y todavia en la lista, alguien lo
 * cobra otra vez.
 */
export function conApartado<P extends { apartados: Apartado[]; ultimos: Apartado[] }>(panel: P, a: Apartado): P {
  const apartados = panel.apartados.filter((x) => x.id !== a.id);
  const ultimos = panel.ultimos.filter((x) => x.id !== a.id);
  return a.estado === 'apartado' ? { ...panel, apartados: [...apartados, a], ultimos } : { ...panel, apartados, ultimos: [a, ...ultimos] };
}

const llano = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Lo que se teclea de un codigo: en minusculas, con un espacio o un guion en medio. */
export const comoCodigo = (texto: string) => texto.toUpperCase().replace(/[\s-]/g, '');

/** Por codigo, por quien es, por que se lleva o por su telefono. */
export function coincide(a: Apartado, texto: string): boolean {
  const t = texto.trim();
  if (!t) return true;
  const codigo = comoCodigo(t);
  if (/^[A-Z0-9]{1,4}$/.test(codigo) && a.codigo.startsWith(codigo)) return true;
  const cifras = t.replace(/\D/g, '');
  if (cifras.length >= 4 && (a.telefono ?? '').replace(/\D/g, '').includes(cifras)) return true;
  const palabras = llano(t).split(/\s+/);
  const donde = llano(`${a.nombre ?? ''} ${a.producto}`);
  return palabras.every((p) => donde.includes(p));
}

/** Que se dice de uno que ya no espera: quien lo ensena en el mostrador quiere saber por que. */
export function porQueNoEspera(a: Apartado, ahora: number): string {
  const cuando = cuandoEs(a.cuando ?? a.hasta, ahora);
  if (a.estado === 'vendido') return `Ya se cobró ${cuando}.`;
  if (a.estado === 'soltado') return `Se soltó ${cuando}.`;
  return `Caducó ${cuando}.`;
}

/**
 * Uno caducado vuelve a la venta. Antes de guardarselo otra vez, o de cobrarlo, hay que ver que siga
 * habiendo: puede que lo haya apartado otra persona. El servidor lo mira al guardarlo, no al cobrarlo.
 */
export function quedaPara(a: Apartado, existencias: number | null | undefined, esperan: Apartado[]): boolean {
  if (existencias == null || a.producto_id == null) return true;
  const deOtros = esperan.filter((x) => x.producto_id === a.producto_id && x.id !== a.id).reduce((n, x) => n + x.unidades, 0);
  return existencias - deOtros >= a.unidades;
}

// --- La campana ------------------------------------------------------------------------------

// `unidades`: avisos_del_negocio() aun no las manda; sin ellas se dice solo el producto.
export interface ApartadoNuevo { id: string; producto: string; unidades?: number; nombre: string | null; creado_en: string; hasta: string }

/**
 * Un aviso por cada apartado que nadie ha visto todavia: hay que quitarlo del mostrador antes de que lo
 * compre otro. Sin agruparlos: en una sola linea, el numero de la campana bajaria al llegar uno mas. Visto
 * uno, deja de contar; sigue en Stock hasta que se recoja.
 */
export function avisosDeApartados(apartados: ApartadoNuevo[], vistos: ReadonlySet<string>, ahora: number): AvisoItem[] {
  return apartados.filter((a) => !vistos.has(a.id) && Date.parse(a.hasta) > ahora).map((a) => ({
    id: `apartado:${a.id}`,
    categoria: 'inventario',
    urgencia: 'alta',
    titulo: `${(a.nombre ?? '').trim() || 'Alguien'} ha apartado ${queEs({ producto: a.producto, unidades: a.unidades ?? 1 })}`,
    subtitulo: `Guárdalo hasta ${cuandoEs(a.hasta, ahora)}`,
    accion: 'Ver',
    ts: Date.parse(a.creado_en),
    ruta: `/(tabs)/inventario?apartado=${a.id}`,
  }));
}
