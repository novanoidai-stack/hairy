// La cita, por forma (docs/fase-b/LENGUAJE.md).
//
// El estado se ve por la forma para no depender del color. QUE estado tiene una
// cita lo decide `faseDeCita` (estadoCita.ts), la misma regla que usa el inspector:
// si la agenda y el inspector contaran cosas distintas de una misma cita, una de las
// dos estaria mintiendo. Aqui solo se traduce a lo que pone dentro.
//
// «En el salón» quiere decir que alguien ha marcado que la clienta ha llegado, no que
// el reloj diga que deberia estar. Asi la tarjeta negra significa lo que dice.

import { ETIQUETA_FASE, faseDeCita, type CitaParaEstado, type FaseCita } from './estadoCita.ts';

export type FormaCita = FaseCita;

export interface VistaForma {
  forma: FormaCita;
  /** Texto corto del estado. Vacio cuando lo normal no necesita decirse. */
  etiqueta: string;
  /** Falta cobrarla o cerrarla: lleva la marca de cobro pendiente. */
  pendienteCobro: boolean;
}

export function formaDeCita(cita: CitaParaEstado, nowMs: number): VistaForma {
  const forma = faseDeCita(cita, nowMs);
  return {
    forma,
    // Lo normal no se dice: una cita confirmada no lleva etiqueta.
    etiqueta: forma === 'confirmada' ? '' : ETIQUETA_FASE[forma],
    pendienteCobro: forma === 'terminada',
  };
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
