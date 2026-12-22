// Lo que este dispositivo recuerda de la tienda: que apartados ha visto ya alguien, la ultima categoria, y
// cuales se cobraron sin llegar a cerrarse porque la red se fue a mitad. Esto no se puede perder: el dinero ya
// esta en caja, y ofrecer «Cobrar» otra vez seria cobrarle dos veces a la misma persona.

type Caja = Pick<Storage, 'getItem' | 'setItem'>;

const VISTOS = 'mecha:tienda:vistos';
const COBRADOS = 'mecha:tienda:cobrados:';
const CATEGORIA = 'mecha:tienda:categoria:';
// Un apartado vive como mucho dos semanas: con esto sobra y no crece sin fin.
const MAX_VISTOS = 300;

const memoria = new Map<string, string>();
const enMemoria: Caja = { getItem: (k) => memoria.get(k) ?? null, setItem: (k, v) => { memoria.set(k, v); } };

/** El almacen del navegador. Donde no lo hay o no deja tocarlo, la memoria: vale para esta visita. */
export function almacen(): Caja {
  try { return window.localStorage ?? enMemoria; } catch { return enMemoria; }
}

function leer<T>(caja: Caja, clave: string, vacio: T, vale: (v: unknown) => boolean): T {
  try {
    const v: unknown = JSON.parse(caja.getItem(clave) ?? 'null');
    return vale(v) ? (v as T) : vacio;
  } catch { return vacio; }
}

function guardar(caja: Caja, clave: string, valor: unknown): void {
  try { caja.setItem(clave, JSON.stringify(valor)); } catch { /* lleno: no hay donde apuntarlo */ }
}

export const vistos = (caja: Caja): Set<string> => new Set(leer<string[]>(caja, VISTOS, [], Array.isArray));

/** Devuelve si habia alguno por ver: si no, no hay nada que repintar. */
export function apuntarVistos(caja: Caja, ids: string[]): boolean {
  const ya = vistos(caja);
  const nuevos = ids.filter((id) => !ya.has(id));
  if (nuevos.length === 0) return false;
  guardar(caja, VISTOS, [...ya, ...nuevos].slice(-MAX_VISTOS));
  return true;
}

export interface CobroSinCerrar {
  cobro: string;
  /** Lo que se aparto, para mirar en el cobro cuantas se ha llevado. */
  producto: string | null;
  /** Otra caja ya lo habia cobrado: ya no hay nada que cerrar, pero si que contar. */
  doble?: true;
}

/** Apartado -> su cobro. Por negocio: en el mismo ordenador se puede entrar con otra cuenta. */
export const cobradosSinCerrar = (caja: Caja, negocioId: string): Record<string, CobroSinCerrar> =>
  leer<Record<string, CobroSinCerrar>>(caja, COBRADOS + negocioId, {}, (v) => !!v && typeof v === 'object' && !Array.isArray(v));

/** Con `null` se quita: ya esta cerrado. */
export function apuntarCobrado(caja: Caja, negocioId: string, id: string, cobro: CobroSinCerrar | null): void {
  const todos = { ...cobradosSinCerrar(caja, negocioId) };
  if (cobro) todos[id] = cobro; else delete todos[id];
  guardar(caja, COBRADOS + negocioId, todos);
}

/** La categoria de la ultima vez que se subieron fotos, que casi siempre es la misma. */
export const ultimaCategoria = (caja: Caja, negocioId: string): string => leer(caja, CATEGORIA + negocioId, '', (v) => typeof v === 'string');
export const recordarCategoria = (caja: Caja, negocioId: string, categoria: string): void => guardar(caja, CATEGORIA + negocioId, categoria);
