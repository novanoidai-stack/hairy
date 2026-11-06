// La cita, por forma (docs/fase-b/LENGUAJE.md).
//
// El estado se ve por la forma para no depender del color. QUE estado tiene una
// cita lo sigue decidiendo `bloqueDeCita`, que es tambien lo que usa el nativo:
// aqui solo se traduce a la forma y a lo que debe poner dentro segun el sitio.

import { bloqueDeCita } from '../agendaBloqueUi.ts';

export type FormaCita =
  | 'sin_confirmar'
  | 'confirmada'
  | 'en_salon'
  | 'terminada'
  | 'cobrada'
  | 'no_vino'
  | 'cancelada';

export interface VistaForma {
  forma: FormaCita;
  /** Texto corto del estado. Vacio cuando lo normal no necesita decirse. */
  etiqueta: string;
  /** Falta cobrarla o cerrarla: lleva la marca de cobro pendiente. */
  pendienteCobro: boolean;
}

export function formaDeCita(
  cita: { estado?: string | null; cobrada?: boolean | null; inicio: string; fin: string },
  nowMs: number,
): VistaForma {
  switch (bloqueDeCita(cita, nowMs).clave) {
    case 'sin_confirmar':
      return { forma: 'sin_confirmar', etiqueta: 'Sin confirmar', pendienteCobro: false };
    case 'curso':
      return { forma: 'en_salon', etiqueta: 'En el salón', pendienteCobro: false };
    case 'sin_cobrar':
      return { forma: 'terminada', etiqueta: 'Sin cobrar', pendienteCobro: true };
    case 'sin_cerrar':
      return { forma: 'terminada', etiqueta: 'Sin cerrar', pendienteCobro: true };
    case 'cobrada':
      return { forma: 'cobrada', etiqueta: 'Cobrada', pendienteCobro: false };
    case 'no_presentada':
      return { forma: 'no_vino', etiqueta: 'No vino', pendienteCobro: false };
    case 'cancelada':
      return { forma: 'cancelada', etiqueta: 'Cancelada', pendienteCobro: false };
    default:
      return { forma: 'confirmada', etiqueta: '', pendienteCobro: false };
  }
}

export type NivelContenido = 'nombre' | 'nombre_hora' | 'dos_lineas' | 'completo';

/**
 * Lo que cabe segun el alto disponible para el texto. En 15 minutos, solo el
 * nombre; en una hora, nombre, servicio y lo que importe. La altura que cuenta es
 * la del tramo de trabajo: en una cita de una hora con cincuenta minutos de
 * reposo, el texto solo dispone de los diez primeros minutos.
 */
export function nivelDeContenido(altoTextoPx: number): NivelContenido {
  if (altoTextoPx < 30) return 'nombre';
  if (altoTextoPx < 46) return 'nombre_hora';
  if (altoTextoPx < 64) return 'dos_lineas';
  return 'completo';
}

/** Señal pedida y sin pagar: la cita no esta segura hasta que se paga. */
export function senalPendiente(c: {
  deposito_requerido?: boolean | null;
  deposito_pagado?: boolean | null;
  estado?: string | null;
}): boolean {
  return !!c.deposito_requerido && !c.deposito_pagado && c.estado !== 'cancelada';
}
