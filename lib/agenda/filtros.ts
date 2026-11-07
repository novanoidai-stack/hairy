// Filtros de la agenda. Estaban escritos tres veces (dia, semana y mes) y cada copia
// tenia que decir lo mismo.

import { CITA_STATUS } from '../constants.ts';

export interface FiltrosAgenda {
  servicio: string;
  estado: string;
}

export const SIN_FILTROS: FiltrosAgenda = { servicio: 'todos', estado: 'todos' };

export function hayFiltros(f: FiltrosAgenda): boolean {
  return f.servicio !== 'todos' || f.estado !== 'todos';
}

export function pasaFiltros(
  c: { servicio_id?: string | null; estado?: string | null; cobrada?: boolean | null },
  f: FiltrosAgenda,
): boolean {
  if (f.servicio !== 'todos' && c.servicio_id !== f.servicio) return false;
  if (f.estado === 'todos') return true;
  if (f.estado === 'cobradas') return !!c.cobrada;
  if (f.estado === 'sin_cobrar') return !c.cobrada && c.estado !== CITA_STATUS.CANCELADA;
  return c.estado === f.estado;
}

export const ESTADOS_FILTRO: { valor: string; etiqueta: string }[] = [
  { valor: 'todos', etiqueta: 'Todas' },
  { valor: CITA_STATUS.PENDIENTE, etiqueta: 'Sin confirmar' },
  { valor: CITA_STATUS.CONFIRMADA, etiqueta: 'Confirmadas' },
  { valor: 'sin_cobrar', etiqueta: 'Sin cobrar' },
  { valor: 'cobradas', etiqueta: 'Cobradas' },
  { valor: CITA_STATUS.COMPLETADA, etiqueta: 'Terminadas' },
  { valor: CITA_STATUS.NO_PRESENTADA, etiqueta: 'No vinieron' },
  { valor: CITA_STATUS.CANCELADA, etiqueta: 'Canceladas' },
];
