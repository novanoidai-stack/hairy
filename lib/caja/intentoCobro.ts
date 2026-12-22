// Un cobro puede quedarse a medias: varias citas son varias llamadas, y la red se corta cuando quiere. Aqui se
// decide en que orden van y, si algo falla, que esta cobrado, que no y que no se sabe. Quien cobra ha cogido ya el
// dinero: decirle «no se ha cobrado nada» sin saberlo es lo que hace que cobre dos veces.
//
// Dos reglas. La primera lleva lo demas del ticket (productos, propina, vale) y va sola: si no entra, no se ha
// cobrado nada y el ticket se puede corregir. Y quedarse sin respuesta no es un «no»: se vuelve a mandar la misma
// llamada, que el servidor no la cobra dos veces (una cita, porque ya esta cobrada; una venta, por su clave).
import { formatEUR } from '../dinero.ts';
import { repartirDescuento } from './ticket.ts';

export interface Llamada { rpc: string; args: Record<string, unknown> }

/** `de_otro`: cuando fuimos a cobrarla ya la habia cobrado otra persona. */
export type EstadoParte = 'por_cobrar' | 'sin_respuesta' | 'rechazada' | 'cobrada' | 'de_otro';

export interface Parte {
  nombre: string;
  /** Null: una venta o un presupuesto. */
  citaId: string | null;
  /** De quien es, si se sabe. */
  clienteId: string | null;
  llamada: Llamada;
  /** Lo que se paga por ella, sin contar la tarjeta regalo. Null: no se ha podido leer su precio. */
  cents: number | null;
  estado: EstadoParte;
  cobroId: string | null;
  /** Por que no, en una frase. */
  motivo: string;
}

export interface TarjetaDelCobro {
  cents: number;
  estado: 'pendiente' | 'sin_respuesta' | 'rechazada' | 'aplicada';
  motivo: string;
}

export interface Intento { partes: Parte[]; tarjeta: TarjetaDelCobro | null }

export interface PuertosDeCobro {
  /** Cobra y devuelve el id del cobro. */
  llamar: (l: Llamada) => Promise<string>;
  /** El cobro de algo que el servidor dice que ya esta cobrado. */
  cobroDe: (p: Parte) => Promise<string | null>;
  descontarTarjeta: (cobroId: string) => Promise<void>;
  frase: (e: unknown) => string;
}

export const parte = (p: Pick<Parte, 'nombre' | 'citaId' | 'llamada' | 'cents'> & { clienteId?: string | null }): Parte =>
  ({ ...p, clienteId: p.clienteId ?? null, estado: 'por_cobrar', cobroId: null, motivo: '' });

const hecha = (p: Parte) => p.estado === 'cobrada' || p.estado === 'de_otro';

/**
 * No ha llegado respuesta, asi que no se sabe si se hizo. Un «no» de la base de datos trae siempre su codigo; un
 * corte, o un intermediario que se cansa de esperar, no.
 */
export function sinRespuesta(e: unknown): boolean {
  const x = e as { code?: unknown; message?: unknown } | null;
  if (/Failed to fetch|NetworkError|Load failed|fetch failed/i.test(String(x?.message ?? ''))) return true;
  return typeof x?.code !== 'string' || x.code === '';
}

/** Sin red la llamada ni sale: ese «no» si se sabe. */
export const SIN_RED = { message: 'No hay conexión a internet.', code: 'SIN_RED' };

/** Un «no» que no viene de la funcion que cobra: no ha llegado a ella (sin red, o con la sesion caducada). */
const niHaLlegado = (e: unknown) => /^(PGRST|SIN_RED)/.test(String((e as { code?: unknown } | null)?.code ?? ''));

/** Con la red a medias una llamada puede quedarse colgada minutos. Pasado el tope se da por perdida y se repite. */
export function aTiempo<T>(peticion: PromiseLike<T>, ms = 20000): Promise<T> {
  let reloj: ReturnType<typeof setTimeout>;
  const tope = new Promise<never>((_, no) => { reloj = setTimeout(() => no({ message: 'Failed to fetch: ha tardado demasiado', code: '' }), ms); });
  return Promise.race([peticion, tope]).finally(() => clearTimeout(reloj));
}

/** El servidor dice que eso ya estaba cobrado. */
export function yaCobrado(e: unknown): boolean {
  return /cita_ya_cobrada|presupuesto_ya_cobrado|cobros_cita_unico/.test(String((e as { message?: unknown } | null)?.message ?? ''));
}

export async function avanzar(i: Intento, puertos: PuertosDeCobro): Promise<Intento> {
  const cobrar = async (p: Parte, laPrimera: boolean): Promise<Parte> => {
    if (hecha(p)) return p;
    try {
      return { ...p, estado: 'cobrada', cobroId: await puertos.llamar(p.llamada), motivo: '' };
    } catch (e) {
      const enDuda = p.estado === 'sin_respuesta';
      // Si antes se quedo sin respuesta, ese cobro es el nuestro (con vale no: repetido, devuelve el suyo). Si no, la
      // cobro otro; y la primera no puede darse por buena, que lleva los productos y la propina.
      const nuestra = enDuda && p.llamada.rpc !== 'club_cobrar_con_vale';
      if (yaCobrado(e) && (nuestra || !laPrimera)) {
        return { ...p, estado: nuestra ? 'cobrada' : 'de_otro', cobroId: await puertos.cobroDe(p).catch(() => null), motivo: '' };
      }
      const nadaClaro = sinRespuesta(e) || (enDuda && niHaLlegado(e));
      return { ...p, estado: nadaClaro ? 'sin_respuesta' : 'rechazada', motivo: puertos.frase(e) };
    }
  };

  const [primera, ...resto] = i.partes;
  const a = await cobrar(primera, true);
  if (!hecha(a)) return { ...i, partes: [a, ...resto] };
  const partes = [a, ...await Promise.all(resto.map((p) => cobrar(p, false)))];

  const t = i.tarjeta;
  if (!t || t.estado === 'aplicada' || t.estado === 'rechazada') return { partes, tarjeta: t };
  const suya = partes.find((p) => p.estado === 'cobrada');
  try {
    const cobroId = suya ? suya.cobroId ?? await puertos.cobroDe(suya) : null;
    if (!cobroId) return { partes, tarjeta: { ...t, estado: 'sin_respuesta', motivo: '' } };
    await puertos.descontarTarjeta(cobroId);
    return { partes, tarjeta: { ...t, estado: 'aplicada', motivo: '' } };
  } catch (e) {
    if (String((e as { message?: unknown } | null)?.message ?? '').includes('tarjeta_ya_aplicada')) return { partes, tarjeta: { ...t, estado: 'aplicada', motivo: '' } };
    // El cobro ya esta hecho: mientras la tarjeta no diga que no, se puede volver a probar.
    return { partes, tarjeta: { ...t, estado: sinRespuesta(e) || niHaLlegado(e) ? 'sin_respuesta' : 'rechazada', motivo: puertos.frase(e) } };
  }
}

/** Todo como se pidio: no hay nada que contarle a quien cobra. */
export const redondo = (i: Intento) => i.partes.every((p) => p.estado === 'cobrada') && (!i.tarjeta || i.tarjeta.estado === 'aplicada');
/** El servidor ha dicho que no y no se ha cobrado nada: el ticket se puede corregir y volver a probar. */
export const nadaCobrado = (i: Intento) => i.partes.every((p) => p.estado === 'por_cobrar' || p.estado === 'rechazada');

/** Algo ha quedado cobrado: quien abrio la hoja tiene que enterarse aunque se cierre a medias. */
export const algoHecho = (i: Intento) => i.partes.some(hecha);
export const cobrosHechos = (i: Intento) => i.partes.flatMap((p) => (p.estado === 'cobrada' && p.cobroId ? [p.cobroId] : []));
/**
 * El cobro con el que va lo que se le entrega a esa persona: si se anula, vuelve con el. Undefined: lo suyo se ha quedado
 * sin cobrar, y lo que tenga por recoger la espera.
 */
export function cobroPara(i: Intento, clienteId: string | null): string | null | undefined {
  const suyas = i.partes.filter((p) => p.clienteId !== null && p.clienteId === clienteId);
  const hechas = (suyas.length > 0 ? suyas : i.partes).filter(hecha);
  return hechas.length === 0 ? undefined : hechas.find((p) => p.cobroId)?.cobroId ?? null;
}
/** Las citas que ya estan cobradas, las cobrara quien las cobrara. */
export const citasCobradas = (i: Intento) => i.partes.flatMap((p) => (hecha(p) && p.citaId ? [p.citaId] : []));

const suma = (partes: Parte[]): number | null => partes.reduce<number | null>((s, p) => (s === null || p.cents === null ? null : s + p.cents), 0);

/** Lo que ha pagado ya la persona y lo que le falta, con la tarjeta regalo descontada una sola vez. */
export function cuentas(i: Intento): { cobradoCents: number | null; faltaCents: number | null } {
  const tarjeta = i.tarjeta && i.tarjeta.estado !== 'rechazada' ? i.tarjeta.cents : 0;
  const hechas = suma(i.partes.filter((p) => p.estado === 'cobrada'));
  const todas = suma(i.partes.filter((p) => p.estado !== 'de_otro'));
  if (hechas === null || todas === null) return { cobradoCents: null, faltaCents: null };
  const pagado = Math.max(0, hechas - tarjeta);
  return { cobradoCents: pagado, faltaCents: Math.max(0, todas - tarjeta) - pagado };
}

const euros = (cents: number) => formatEUR(cents, { decimales: 'auto' });
const enLista = (x: string[]) => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} y ${x[x.length - 1]}`);

/** Lo que ve quien cobra cuando no ha salido redondo. `salida`: el otro boton, si se puede dejar como esta. */
export function loQuePasa(i: Intento, metodo: string): { titulo: string; texto: string; boton: string; salida: string | null } {
  const faltan = i.partes.filter((p) => !hecha(p));
  const dudosas = faltan.filter((p) => p.estado === 'sin_respuesta');
  const { cobradoCents, faltaCents } = cuentas(i);

  if (faltan.length === i.partes.length) {
    const venta = i.partes[0].citaId === null;
    return {
      titulo: 'No ha llegado respuesta',
      texto: `Puede que ya esté cobrado. Vuelve a probar: si lo estaba, no se cobra dos veces.${venta ? ' Si cierras esto, mira en Caja antes de repetirlo.' : ''}`,
      boton: 'Volver a probar', salida: null,
    };
  }

  if (faltan.length > 0) {
    const nombres = enLista(faltan.map((p) => p.nombre));
    const quePaso = [
      ...faltan.filter((p) => p.estado === 'rechazada').map((p) => `${p.nombre}: ${p.motivo}`),
      ...(dudosas.length > 0 ? [`De ${enLista(dudosas.map((p) => p.nombre))} no ha llegado respuesta. Vuelve a probar: si ya se había cobrado, no se cobra dos veces.`] : []),
    ];
    return {
      titulo: faltaCents === null ? `Falta cobrar ${nombres}` : `Falta cobrar ${euros(faltaCents)}`,
      texto: [cobradoCents === null ? 'Lo demás ya está cobrado.' : `Ya se han cobrado ${euros(cobradoCents)}.`, ...quePaso].join(' '),
      boton: faltaCents === null ? 'Cobrar lo que falta' : faltaCents > 0 ? `Cobrar ${euros(faltaCents)} ${metodo}` : 'Terminar',
      salida: 'Dejarlo para luego',
    };
  }

  if (i.tarjeta?.estado === 'rechazada') {
    return {
      titulo: 'La tarjeta regalo no ha valido',
      texto: `${i.tarjeta.motivo} El cobro ya está hecho entero: pide los ${euros(i.tarjeta.cents)} que iba a pagar la tarjeta.`,
      boton: 'Entendido', salida: null,
    };
  }
  if (i.tarjeta && i.tarjeta.estado !== 'aplicada') {
    return {
      titulo: 'Cobrado, pero falta la tarjeta regalo',
      texto: `No ha llegado respuesta al descontar ${euros(i.tarjeta.cents)}. Vuelve a probar: no se descuenta dos veces.`,
      boton: `Descontar ${euros(i.tarjeta.cents)} de la tarjeta`, salida: 'Dejarlo así',
    };
  }

  const otras = i.partes.filter((p) => p.estado === 'de_otro');
  return {
    titulo: otras.length === 1 ? 'Una ya estaba cobrada' : `${otras.length} ya estaban cobradas`,
    texto: `${enLista(otras.map((p) => p.nombre))} se ${otras.length === 1 ? 'cobró' : 'cobraron'} en otro sitio.${cobradoCents === null ? '' : ` Aquí se han cobrado ${euros(cobradoCents)}: no pidas más.`}`,
    boton: 'Entendido', salida: null,
  };
}

/** Queda algo por mandar. Si no, el boton solo cierra. */
export const quedaPorMandar = (i: Intento) => i.partes.some((p) => !hecha(p)) || i.tarjeta?.estado === 'pendiente' || i.tarjeta?.estado === 'sin_respuesta';

export interface CitaPorCobrar { id: string; nombre: string; /** El servicio y sus extras, menos la senal. */ quedaCents: number }

/** Que descuento lleva cada cita y cuanto se paga por ella. La primera lleva tambien lo demas del ticket. */
export function repartirTicket(
  citas: readonly CitaPorCobrar[],
  t: { lineasCents: number; descuentoCents: number; propinaCents: number; valeCents: number },
): Array<{ id: string; nombre: string; descuentoCents: number; cents: number }> {
  const quedan = citas.map((c, n) => c.quedaCents + (n === 0 ? t.lineasCents : 0));
  const descuentos = repartirDescuento(t.descuentoCents, quedan);
  return citas.map((c, n) => {
    const descuentoCents = descuentos[n] + (n === 0 ? t.valeCents : 0);
    return { id: c.id, nombre: c.nombre, descuentoCents, cents: Math.max(0, quedan[n] - descuentoCents) + (n === 0 ? t.propinaCents : 0) };
  });
}
