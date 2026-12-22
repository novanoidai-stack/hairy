// Si la red sale en Salon. Aparte de red.ts: Salon se abre a diario y no tiene por que cargar el resto.
import { contar } from '../dinero.ts';

/** Marca de este navegador: aqui se ha abierto la red alguna vez. */
export const RED_VISTA = 'mecha:red-vista';

export function vistaAlgunaVez(): boolean {
  try { return window.localStorage.getItem(RED_VISTA) === '1'; } catch { return false; }
}

/** Lo que devuelve red_resumen(). */
export type ResumenRed = { papel: 'barberia' | 'barbero' | null; esperan?: number };

/** «2 barberos esperan tu respuesta», o null si no espera nadie. */
export function contarEsperan(red: ResumenRed | null): string | null {
  const n = red?.esperan ?? 0;
  return n > 0 ? `${contar(n, 'barbero')} ${n === 1 ? 'espera' : 'esperan'} tu respuesta` : null;
}
