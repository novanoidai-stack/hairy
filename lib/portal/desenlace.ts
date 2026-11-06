// Que le decimos a la clienta despues de reservar y al abrir su cita. Una cita `pendiente` no es
// una cita confirmada: puede faltar la senal o que el salon confirme a mano (`confirmacionModo`).
// Decir «confirmada» en esos casos es prometer una hora que todavia no es suya.

export type Desenlace = 'confirmada' | 'senal' | 'solicitud';

export function desenlaceReserva(r: { estado: string; deposito_requerido?: boolean | null }): Desenlace {
  if (r.deposito_requerido) return 'senal';
  return r.estado === 'confirmada' ? 'confirmada' : 'solicitud';
}

export type EstadoCita = Desenlace | 'cancelada' | 'completada' | 'no_presentada' | 'pasada';

export function estadoCita(c: {
  estado: string;
  deposito_requerido?: boolean | null;
  deposito_pagado?: boolean | null;
  cancelable?: boolean | null;
}): EstadoCita {
  if (c.estado === 'cancelada') return 'cancelada';
  if (c.estado === 'completada') return 'completada';
  if (c.estado === 'no_presentada') return 'no_presentada';
  if (!c.cancelable) return 'pasada';
  if (c.estado === 'confirmada') return 'confirmada';
  return c.deposito_requerido && !c.deposito_pagado ? 'senal' : 'solicitud';
}
