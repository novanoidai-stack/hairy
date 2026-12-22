// En que punto de su vida esta una cita y que toca hacer con ella.
//
// Fuente unica para el inspector, y para la agenda cuando pinte la forma de cada
// estado (tabla de docs/fase-b/LENGUAJE.md). Todo puro: el reloj entra por
// parametro para que un mismo instante valga para todas las citas de un render.
//
// POR QUE «EN EL SALON» NO ES UN VALOR DE `citas.estado`
// El CHECK de la tabla solo admite cinco estados y ninguno significa «esta aqui».
// Tampoco hace falta una columna: `cita_fases` ya tiene `iniciada_at`, la agenda
// ya la trae embebida en cada cita y su RLS deja escribirla. Que la primera fase
// tenga hora de inicio quiere decir exactamente lo que dice LENGUAJE.md, que la
// clienta esta en silla. Y de regalo queda registrada la hora real de empezar.
import { CITA_STATUS } from '../constants.ts';
import { local } from '../negocio/local.ts';

export type FaseCita =
  | 'sin_confirmar'
  | 'confirmada'
  | 'en_salon'
  | 'terminada'
  | 'cobrada'
  | 'no_vino'
  | 'cancelada';

export interface MarcaFase {
  id?: string;
  orden: number;
  tipo?: string | null;
  iniciada_at?: string | null;
  cerrada_at?: string | null;
}

export interface CitaParaEstado {
  estado?: string | null;
  cobrada?: boolean | null;
  inicio: string;
  fin: string;
  cita_fases?: MarcaFase[] | null;
}

const VIVA = new Set<string>([CITA_STATUS.PENDIENTE, CITA_STATUS.CONFIRMADA]);

/** Fases de la cita en orden de ejecucion. */
export function fasesOrdenadas<T extends { orden: number }>(fases?: T[] | null): T[] {
  return [...(fases ?? [])].sort((a, b) => a.orden - b.orden);
}

/** La primera fase: la que se marca cuando la clienta se sienta. */
export function primeraFase<T extends { orden: number }>(fases?: T[] | null): T | null {
  return fasesOrdenadas(fases)[0] ?? null;
}

/**
 * True si alguien ha dicho que la clienta ha llegado y la cita sigue abierta.
 * Una cita cobrada, cancelada o no presentada ya no esta «en el salon» aunque
 * conserve la marca: la marca es historia, el estado manda.
 */
export function citaEnSalon(cita: CitaParaEstado): boolean {
  if (cita.cobrada) return false;
  if (!VIVA.has(cita.estado ?? CITA_STATUS.PENDIENTE)) return false;
  return (cita.cita_fases ?? []).some((f) => !!f.iniciada_at);
}

export function faseDeCita(cita: CitaParaEstado, ahoraMs: number): FaseCita {
  const estado = cita.estado ?? CITA_STATUS.PENDIENTE;
  if (estado === CITA_STATUS.CANCELADA) return 'cancelada';
  if (estado === CITA_STATUS.NO_PRESENTADA) return 'no_vino';
  // El cobro manda sobre `estado`: `crear_cobro_desde_cita` no toca el estado, asi
  // que una cita cobrada puede seguir «confirmada» hasta que pase el cron.
  if (cita.cobrada) return 'cobrada';
  if (estado === CITA_STATUS.COMPLETADA || estado === CITA_STATUS.FINALIZADA) return 'terminada';
  if (citaEnSalon(cita)) return 'en_salon';
  // Su hora ya paso y nadie la cerro: para quien la abre es una cita por cobrar.
  if (new Date(cita.fin).getTime() <= ahoraMs) return 'terminada';
  return estado === CITA_STATUS.PENDIENTE ? 'sin_confirmar' : 'confirmada';
}

export const ETIQUETA_FASE: Record<FaseCita, string> = {
  sin_confirmar: 'Sin confirmar',
  confirmada: 'Confirmada',
  en_salon: local('En el salón'),
  terminada: 'Sin cobrar',
  cobrada: 'Cobrada',
  no_vino: 'No vino',
  cancelada: 'Cancelada',
};

export type AccionPrincipal =
  | { tipo: 'confirmar'; etiqueta: string }
  | { tipo: 'enlace_senal'; etiqueta: string }
  | { tipo: 'llegada'; etiqueta: string }
  | { tipo: 'cobrar'; etiqueta: string }
  | { tipo: 'terminar'; etiqueta: string }
  | { tipo: 'restaurar'; etiqueta: string }
  | { tipo: 'reagendar'; etiqueta: string }
  | { tipo: 'proxima'; etiqueta: string };

export interface ContextoAccion {
  ahoraMs: number;
  /** Importe que queda por cobrar. null = todavia no se sabe. */
  totalCents: number | null;
  /** Eslabon 2 o posterior de una cadena: la clienta ya esta dentro. */
  eslabonPosterior?: boolean;
  /** Pedida una señal que no se ha pagado: la pelota esta en el tejado de la clienta. */
  senalPendiente?: boolean;
}

function mismoDia(a: number, b: number): boolean {
  return new Date(a).toDateString() === new Date(b).toDateString();
}

/** «45 €», «45,50 €». Sin decimales cuando no aportan. */
export function fmtEuros(cents: number): string {
  const euros = cents / 100;
  const entero = Math.round(cents) % 100 === 0;
  return `${euros.toLocaleString('es-ES', {
    minimumFractionDigits: entero ? 0 : 2,
    maximumFractionDigits: entero ? 0 : 2,
  })} €`;
}

/**
 * La unica accion principal de la cita. null quiere decir que no hay nada que
 * empujar ahora mismo (una confirmada de la semana que viene): mejor no enseñar
 * un boton grande que inventarse uno.
 */
export function accionPrincipal(
  cita: CitaParaEstado,
  ctx: ContextoAccion,
): AccionPrincipal | null {
  const fase = faseDeCita(cita, ctx.ahoraMs);
  const inicioMs = new Date(cita.inicio).getTime();
  const esHoy = mismoDia(inicioMs, ctx.ahoraMs);
  const llegada: AccionPrincipal = {
    tipo: 'llegada',
    etiqueta: ctx.eslabonPosterior ? 'Empezar' : 'Ha llegado',
  };
  const cobrar = (): AccionPrincipal | null => {
    if (ctx.totalCents === null) return { tipo: 'cobrar', etiqueta: 'Cobrar' };
    if (ctx.totalCents > 0) return { tipo: 'cobrar', etiqueta: `Cobrar ${fmtEuros(ctx.totalCents)}` };
    return null;
  };

  switch (fase) {
    case 'sin_confirmar':
      // Una pendiente sin señal es una reserva que espera al salon (confirmacionModo
      // 'manual'): lo que toca es confirmarla, aunque ya sea la hora. Si esta delante,
      // «Ha llegado» queda a un gesto y confirma de paso. Con señal sin pagar la que
      // tiene que moverse es la clienta, y lo util es tener su enlace a mano.
      return ctx.senalPendiente
        ? { tipo: 'enlace_senal', etiqueta: 'Copiar enlace de señal' }
        : { tipo: 'confirmar', etiqueta: 'Confirmar' };
    case 'confirmada':
      return esHoy ? llegada : null;
    case 'en_salon':
      // Nada que cobrar (servicio gratis, señal que lo cubre todo): solo cerrar.
      return cobrar() ?? { tipo: 'terminar', etiqueta: 'Terminar' };
    case 'terminada':
      return cobrar();
    case 'cobrada':
      return { tipo: 'proxima', etiqueta: 'Dar la próxima cita' };
    case 'no_vino':
      return { tipo: 'reagendar', etiqueta: 'Dar otra cita' };
    case 'cancelada':
      return { tipo: 'restaurar', etiqueta: 'Restaurar cita' };
  }
}

export type Gesto =
  | 'mover'
  | 'repetir'
  | 'cancelar'
  | 'rechazar'
  | 'confirmar'
  | 'llegada'
  | 'no_vino'
  | 'retraso'
  | 'encadenar'
  | 'terminar';

export interface ContextoGestos {
  ahoraMs: number;
  /** El salon tiene activada la recolocacion por retraso. */
  retrasosActivo?: boolean;
  /** Entro por el portal, WhatsApp o una IA: no la apunto nadie del salon. */
  reservaEntrante?: boolean;
  senalPendiente?: boolean;
}

/**
 * Lo que queda a un gesto de la acción principal. No se enseña lo que no se
 * puede hacer: una cita futura no puede «no venir», y el servidor lo rechazaria
 * (`marcar_cita_no_show` devuelve `cita_futura`).
 *
 * «No vino» es siempre un gesto y nunca algo automatico: puede capturar una
 * fianza, asi que hace falta que una persona lo pida. Por eso tampoco es nunca la
 * accion principal, que responde a Intro.
 */
export function gestosDeCita(cita: CitaParaEstado, ctx: ContextoGestos): Gesto[] {
  const fase = faseDeCita(cita, ctx.ahoraMs);
  const inicioMs = new Date(cita.inicio).getTime();
  const yaEmpezo = ctx.ahoraMs >= inicioMs;
  const out: Gesto[] = [];
  switch (fase) {
    case 'sin_confirmar':
      if (yaEmpezo) out.push('llegada');
      if (ctx.senalPendiente) out.push('confirmar');
      out.push('mover', 'repetir');
      if (ctx.retrasosActivo && !yaEmpezo) out.push('retraso');
      if (yaEmpezo) out.push('no_vino');
      // Una reserva que entra sola se rechaza; lo apuntado en el salon, se cancela.
      out.push(ctx.reservaEntrante ? 'rechazar' : 'cancelar');
      break;
    case 'confirmada':
      out.push('mover', 'repetir');
      if (ctx.retrasosActivo && !yaEmpezo) out.push('retraso');
      if (yaEmpezo) out.push('no_vino');
      out.push('cancelar');
      break;
    case 'en_salon':
      out.push('encadenar', 'terminar', 'repetir', 'cancelar');
      break;
    case 'terminada':
      out.push('repetir', 'no_vino');
      break;
    case 'cobrada':
      out.push('encadenar');
      break;
    case 'no_vino':
    case 'cancelada':
      break;
  }
  return out;
}

/** Se puede seguir editando la cita. Lo cobrado y lo cerrado no se retoca. */
export function citaEditable(fase: FaseCita): boolean {
  return fase === 'sin_confirmar' || fase === 'confirmada' || fase === 'en_salon' || fase === 'terminada';
}
