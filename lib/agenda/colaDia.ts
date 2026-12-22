// La cola del dia: lo que tiene que resolver el mostrador. Reservas por confirmar,
// clientas que no llegan, turnos sin cita y lista de espera.

import { CITA_STATUS } from '../constants.ts';
import { senalPendiente } from './formaCita.ts';
import { clientaDentroPorCadena, estadoLlegada, type CfgLlegada, type Llegada } from './llegada.ts';
import type { CitaParaEstado } from './estadoCita.ts';

/** Fila de `por_confirmar` en `avisos_del_negocio()`. */
export interface PorConfirmar {
  id: string;
  inicio: string;
  cliente_id: string | null;
  created_at: string | null;
  vencida: boolean;
}

interface CitaCola extends CitaParaEstado {
  id: string;
  cliente_id?: string | null;
  grupo_id?: string | null;
  orden_en_grupo?: number | null;
  deposito_requerido?: boolean | null;
  deposito_pagado?: boolean | null;
  created_at?: string | null;
  canal?: string | null;
}

/**
 * Reserva que el salon tiene que confirmar: pendiente y sin señal por pagar. Con señal
 * pendiente no es el salon quien tiene la pelota: la cita se confirma sola al pagarla.
 * Es la misma lista que devuelve la RPC, calculada con lo que la agenda ya tiene, para
 * no gastar una consulta en contar. Y la misma regla (espera_al_salon): si las reservas entran
 * solas, o la cita la puso el propio salon, no hay nada que confirmar a mano. Sin esto el boton
 * decia 4 y el panel salia vacio.
 */
export function porConfirmarLocal(citas: CitaCola[], ahoraMs: number, modo: string | null | undefined = 'auto'): PorConfirmar[] {
  if (modo !== 'manual') return [];
  return citas
    .filter(
      (c) =>
        c.estado === CITA_STATUS.PENDIENTE &&
        (c.canal ?? '') !== 'manual' &&
        !senalPendiente(c) &&
        new Date(c.fin).getTime() > ahoraMs,
    )
    .map((c) => ({
      id: c.id,
      inicio: c.inicio,
      cliente_id: c.cliente_id ?? null,
      created_at: c.created_at ?? null,
      vencida: false,
    }))
    .sort((a, b) => new Date(a.inicio).getTime() - new Date(b.inicio).getTime());
}

/** Lo que dice la RPC manda. Si aun no trae la lista, vale la cuenta local. */
export function fundirPorConfirmar(
  remota: PorConfirmar[] | null | undefined,
  local: PorConfirmar[],
): PorConfirmar[] {
  if (!Array.isArray(remota)) return local;
  return [...remota].sort((a, b) => new Date(a.inicio).getTime() - new Date(b.inicio).getTime());
}

export interface SinLlegar<C> {
  cita: C;
  llegada: Llegada;
}

export function citasSinLlegar<C extends CitaCola>(citasHoy: C[], ahoraMs: number, cfg: CfgLlegada): SinLlegar<C>[] {
  const res: SinLlegar<C>[] = [];
  for (const cita of citasHoy) {
    const llegada = estadoLlegada(cita, ahoraMs, cfg, { clientaDentro: clientaDentroPorCadena(cita, citasHoy) });
    if (llegada.estado !== 'a_tiempo') res.push({ cita, llegada });
  }
  return res.sort((a, b) => b.llegada.minutos - a.llegada.minutos);
}

export interface TurnoCola {
  id: string;
  estado: string;
  orden?: number | null;
  llegada_at?: string | null;
}

/** Cada turno que espera delante son unos 20 minutos. Es una estimacion y se dice asi. */
export const MIN_POR_TURNO = 20;

export function agruparCola<T extends TurnoCola>(turnos: T[]): { esperando: T[]; enAtencion: T[]; esperaMin: number } {
  const esperando = turnos.filter((t) => t.estado === 'esperando');
  return {
    esperando,
    enAtencion: turnos.filter((t) => t.estado === 'en_atencion'),
    esperaMin: esperando.length * MIN_POR_TURNO,
  };
}

export type FranjaEspera = 'manana' | 'tarde' | 'cualquiera';

/** Encaja un hueco con lo que pidio quien espera. La mañana acaba a las 14:00. */
export function huecoEncajaEnFranja(franja: FranjaEspera | string | null | undefined, minuto: number): boolean {
  if (franja === 'manana') return minuto < 14 * 60;
  if (franja === 'tarde') return minuto >= 14 * 60;
  return true;
}
