// Ha llegado o no ha llegado.
//
// Pasada la hora de una cita, sin check-in, la agenda lo enseña y pregunta. Nunca
// decide: marcar no-show puede capturar una fianza y muchos salones no hacen check-in,
// asi que "no consta que haya llegado" no quiere decir "no ha venido". Una persona
// mira a la silla y contesta.
//
// Y solo pregunta en un salon que marca llegadas. En uno que no usa «Ha llegado», cada
// cita en curso diria que va tarde: ruido falso. Ahi manda la hora (ver formaDeCita).
//
// El check-in es la marca `iniciada_at` de las fases (ver citaEnSalon en estadoCita).

import { CITA_STATUS } from '../constants.ts';
import { citaEnSalon, type CitaParaEstado, type MarcaFase } from './estadoCita.ts';
import { MINUTO_MS } from './tiempo.ts';

export type EstadoLlegada = 'a_tiempo' | 'tarde' | 'quiza_no_vino';

export interface CfgLlegada {
  retrasoGraceMin: number;
  noShowGraceMin: number;
  contadorRetraso: boolean;
  /** El salon marca llegadas: ver usaCheckIn. Sin eso no hay nada que preguntar. */
  conCheckIn: boolean;
}

/** Ventana para saber si un salon usa el check-in: dos semanas cubren unas vacaciones. */
export const DIAS_USO_CHECK_IN = 14;

/**
 * True si alguien ha marcado una fase como empezada en las ultimas dos semanas. Solo lo
 * escribe una persona (Ha llegado, reloj de reposo, panel de fases): ningun cron lo toca,
 * asi que dice de verdad si en este salon se usa.
 */
export function usaCheckIn(
  citas: { cita_fases?: MarcaFase[] | null }[],
  ahoraMs: number,
  dias: number = DIAS_USO_CHECK_IN,
): boolean {
  const desde = ahoraMs - dias * 24 * 60 * MINUTO_MS;
  return citas.some((c) =>
    (c.cita_fases ?? []).some((f) => !!f.iniciada_at && new Date(f.iniciada_at).getTime() >= desde),
  );
}

export interface Llegada {
  estado: EstadoLlegada;
  /** Minutos desde la hora de la cita. */
  minutos: number;
  /** Lo que pone en la cita. Vacio si no hay nada que decir. */
  texto: string;
}

const A_TIEMPO: Llegada = { estado: 'a_tiempo', minutos: 0, texto: '' };

export function estadoLlegada(
  cita: CitaParaEstado,
  ahoraMs: number,
  cfg: CfgLlegada,
  opciones: { clientaDentro?: boolean } = {},
): Llegada {
  if (!cfg.conCheckIn) return A_TIEMPO;
  const estado = cita.estado ?? CITA_STATUS.PENDIENTE;
  if (estado !== CITA_STATUS.PENDIENTE && estado !== CITA_STATUS.CONFIRMADA) return A_TIEMPO;
  if (cita.cobrada || citaEnSalon(cita)) return A_TIEMPO;
  // Eslabon de una cadena con la clienta ya dentro: viene de otra silla, no de la calle.
  if (opciones.clientaDentro) return A_TIEMPO;

  const inicioMs = new Date(cita.inicio).getTime();
  // Acabada su hora ya no se espera a nadie: pasa a ser una cita por cerrar.
  if (ahoraMs < inicioMs || ahoraMs >= new Date(cita.fin).getTime()) return A_TIEMPO;

  const minutos = Math.floor((ahoraMs - inicioMs) / MINUTO_MS);
  if (minutos >= cfg.noShowGraceMin) {
    return { estado: 'quiza_no_vino', minutos, texto: '¿No vino?' };
  }
  if (minutos >= cfg.retrasoGraceMin) {
    return { estado: 'tarde', minutos, texto: cfg.contadorRetraso ? `Va tarde ${minutos} min` : 'Va tarde' };
  }
  return A_TIEMPO;
}

/**
 * True si la clienta de un eslabon ya esta en el salon por un eslabon anterior de su
 * cadena: con el anterior empezado o terminado, no se le puede considerar tarde.
 */
export function clientaDentroPorCadena(
  cita: { id: string; grupo_id?: string | null; cliente_id?: string | null; orden_en_grupo?: number | null; inicio: string },
  citas: (CitaParaEstado & { id: string; grupo_id?: string | null; cliente_id?: string | null; orden_en_grupo?: number | null })[],
): boolean {
  if (!cita.grupo_id) return false;
  const inicio = new Date(cita.inicio).getTime();
  return citas.some(
    (c) =>
      c.id !== cita.id &&
      c.grupo_id === cita.grupo_id &&
      c.cliente_id === cita.cliente_id &&
      new Date(c.inicio).getTime() < inicio &&
      (citaEnSalon(c) || c.estado === CITA_STATUS.COMPLETADA),
  );
}
