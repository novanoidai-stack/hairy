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
  // Como esta ahora lo que aparto. Lo que hay en Stock, o null si ese producto no lleva la cuenta.
  en_stock?: number | null;
  // Si el producto sigue saliendo en la web: de alta, publicado y con precio.
  a_la_venta?: boolean;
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

// Se cuenta aqui y no con lo libre que dice el servidor, que a uno que caduca con la pagina abierta aun lo tenia por apartado.
const deOtros = (a: Apartado, esperan: Apartado[]) =>
  esperan.filter((x) => x.producto_id === a.producto_id && x.id !== a.id).reduce((n, x) => n + x.unidades, 0);

/**
 * Si hay para darselo. A uno que espera se lo pueden haber vendido en caja. Uno caducado vuelve a la venta: lo que tengan
 * apartado otros ya no es suyo. Sin la cuenta en Stock no se sabe: decide quien lo tiene delante.
 */
export function hayPara(a: Apartado, esperan: Apartado[]): boolean {
  if (a.en_stock == null) return true;
  return a.en_stock - (a.estado === 'apartado' ? 0 : deOtros(a, esperan)) >= a.unidades;
}

/** De uno que espera y no se puede dar entero. */
export const loQueQueda = (a: Apartado): string => (a.en_stock ? `Solo ${a.en_stock === 1 ? 'queda' : 'quedan'} ${a.en_stock}` : 'Ya no queda');

/** De uno caducado: que ha sido de lo que aparto. Nada, si no se sabe. */
export function queFueDe(a: Apartado, hay: boolean): string {
  if (a.en_stock == null) return '';
  if (!hay) return 'Ya no queda: se vendió o lo ha apartado otra persona.';
  return a.a_la_venta ? 'Está otra vez a la venta y sigue libre.' : 'Ya no está en la web, pero aún te queda.';
}

/** Al soltarlo, si alguien lo puede apartar en la web: que quede, y que no sea para otro que ya espera. */
export const vuelveALaVenta = (a: Apartado, esperan: Apartado[]): boolean => !!a.a_la_venta && (a.en_stock ?? 0) > deOtros(a, esperan);

/** Las unidades de un producto que alguien va a venir a recoger. */
export const apartadasDe = (productoId: string, apartados: Apartado[], ahora: number): number =>
  apartados.filter((a) => a.producto_id === productoId && !caducado(a, ahora)).reduce((n, a) => n + a.unidades, 0);

// --- Al vender en el local ----------------------------------------------------------------------

/**
 * Lo que hay que saber antes de vender `cantidad` de un producto que otra gente ha apartado. Null: hay para todos, o no se
 * sabe. No impide venderlo: decide quien esta delante. `salvo`: el apartado que se esta cobrando.
 */
export function avisoAlVender(productoId: string, cantidad: number, apartados: Apartado[], ahora: number, salvo?: string | null): string | null {
  const suyos = apartados.filter((a) => a.producto_id === productoId && a.id !== salvo && !caducado(a, ahora));
  const hay = suyos[0]?.en_stock;
  if (hay == null) return null;
  const guardados = suyos.reduce((n, a) => n + a.unidades, 0);
  if (hay - guardados >= cantidad) return null;
  if (suyos.length > 1) return `${hay > 0 ? `Hay ${hay}` : 'No queda ninguno'} y ${guardados} están apartados en la web.`;
  const [a] = suyos;
  return `${(a.nombre ?? '').trim() || 'Alguien'} ${a.unidades > 1 ? `tiene ${a.unidades} apartados` : 'lo tiene apartado'} hasta ${cuandoEs(a.hasta, ahora)}, y ${hay > 0 ? `solo hay ${hay}` : 'no queda ninguno'}.`;
}

// --- Al cobrarlo -------------------------------------------------------------------------------

/**
 * Cuantas de lo apartado hay en el cobro: en la hoja se puede bajar la cantidad o quitar la linea. Null si no se sabe. Sin
 * ninguna linea a la vista no es que no se haya llevado nada: quien no lleva el negocio solo lee los cobros suyos.
 */
export function llevadas(lineas: { ref_id: string | null; cantidad: number }[], productoId: string | null): number | null {
  if (!productoId || lineas.length === 0) return null;
  return lineas.filter((l) => l.ref_id === productoId).reduce((n, l) => n + l.cantidad, 0);
}

/** Lo que se dice al volver de cobrar. Sin saber cuantas se ha llevado, se da por entero. */
export function trasCobrar(a: Apartado, lleva: number | null): string {
  if (lleva === 0) return `Cobrado, pero sin ${a.producto}: sigue apartado.`;
  if (lleva != null && lleva < a.unidades) return `Cobrado. Había apartado ${a.unidades} y se ha llevado ${lleva}.`;
  return `Cobrado: ${queEs({ producto: a.producto, unidades: lleva ?? a.unidades })}${a.nombre ? `, de ${a.nombre}` : ''}.`;
}

const COBRADO_PERO: Record<string, string> = {
  red: 'Cobrado. Se apuntará como recogido en cuanto vuelva la conexión.',
  soltado: 'Cobrado. Lo habían soltado mientras tanto, pero el cobro está en Caja.',
  vendido: 'Cobrado, pero ya lo habían cobrado en otra caja. Hay dos cobros: anula uno en Caja.',
  apartado: 'Cobrado. El apartado ya no existía.',
};

/** Cobrado y sin poder cerrar el apartado. Va primero el dinero: si no, se lee que hay que cobrarlo otra vez. */
export const cobradoPero = (codigo: string): string =>
  COBRADO_PERO[codigo] ?? 'Cobrado, pero el apartado sigue abierto. Suéltalo para que nadie lo cobre otra vez.';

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
