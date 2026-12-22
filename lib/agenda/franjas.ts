// Lo que no es tiempo libre en la columna de un profesional: salon cerrado, fuera
// de su jornada, pausas entre turnos y bloqueos.
//
// Sale de ProfessionalColumn.web.tsx, donde se calculaba dentro del render. El
// calculo es el mismo; solo cambian dos cosas:
//   - los limites del dia salen del rango real de la rejilla y no de 9 y 20;
//   - cada franja dice a que familia pertenece, que es lo que decide como se pinta
//     y si se puede soltar encima.
//
// OJO con los dos convenios de dia de la semana, que aqui conviven:
//   negocio_horarios.dia_semana      0 = LUNES
//   horarios_profesional.dia_semana  0 = DOMINGO
// Ver el vigilante horarios-convenio.

import { BLOQUEO_LABELS } from '../agendaBloqueUi.ts';
import { claveDia, enDia, horaAMinutos, minutosEnDia, minutosAHora, type RangoDia } from './tiempo.ts';
import { local } from '../negocio/local.ts';

export type ClaseFranja =
  /** El salon no atiende: antes de abrir, despues de cerrar o el dia entero. */
  | 'cerrado'
  /** La persona no trabaja a esa hora. */
  | 'fuera'
  /** Pausa entre dos turnos, o descanso puesto a mano. */
  | 'pausa'
  /** Bloqueo puntual: reunion, formacion, baja... */
  | 'bloqueo'
  /** Hueco retenido por una propuesta de cambio pendiente. */
  | 'reserva';

export interface Franja {
  id: string;
  clase: ClaseFranja;
  tipo: string;
  iniMin: number;
  finMin: number;
  etiqueta: string;
  motivo: string | null;
  /** Bloqueo real de la BD. Las franjas calculadas no tienen fila detras. */
  real: boolean;
  /** Cuantas franjas anteriores se le solapan: desplaza su texto para no pisarlas. */
  fila: number;
}

export interface HorarioSalon {
  dia_semana?: number;
  abierto?: boolean | null;
  apertura?: string | null;
  cierre?: string | null;
}

export interface TurnoProfesional {
  profesional_id?: string;
  dia_semana?: number;
  hora_inicio: string;
  hora_fin: string;
  turno?: number | null;
}

export interface BloqueoCrudo {
  id: string;
  profesional_id?: string | null;
  inicio: string;
  fin: string;
  tipo?: string | null;
  motivo?: string | null;
}

export interface CierreSalon {
  fecha: string;
  motivo?: string | null;
}

/** Fila de negocio_horarios de ese dia. */
export function horarioSalonDe(horarios: HorarioSalon[], dia: Date): HorarioSalon | null {
  const convenioLunes = (dia.getDay() + 6) % 7;
  return horarios.find((h) => h.dia_semana === convenioLunes) ?? null;
}

export function cierreDe(cierres: CierreSalon[], dia: Date): CierreSalon | null {
  const clave = claveDia(dia);
  return cierres.find((c) => c.fecha === clave) ?? null;
}

export function salonCerradoElDia(horario: HorarioSalon | null, cierre: CierreSalon | null): boolean {
  return (!!horario && horario.abierto === false) || !!cierre;
}

/** Turnos de un profesional ese dia, en orden. */
export function turnosDe(turnos: TurnoProfesional[], profesionalId: string, dia: Date): TurnoProfesional[] {
  const convenioDomingo = dia.getDay();
  return turnos
    .filter((t) => t.profesional_id === profesionalId && t.dia_semana === convenioDomingo)
    .sort((a, b) => (a.turno ?? 1) - (b.turno ?? 1));
}

function claseDeBloqueo(tipo: string | null | undefined): ClaseFranja {
  if (tipo === 'descanso') return 'pausa';
  if (tipo === 'reserva_temporal') return 'reserva';
  return 'bloqueo';
}

export interface EntradaFranjas {
  dia: Date;
  rango: RangoDia;
  profesionalId: string;
  turnos: TurnoProfesional[];
  horarioSalon: HorarioSalon | null;
  cierre: CierreSalon | null;
  bloqueos: BloqueoCrudo[];
}

export function franjasDeProfesional(e: EntradaFranjas): Franja[] {
  const { dia, rango, profesionalId, horarioSalon, cierre } = e;
  const cerradoTodoElDia = salonCerradoElDia(horarioSalon, cierre);
  const turnosHoy = turnosDe(e.turnos, profesionalId, dia);
  const tieneHorario = e.turnos.some((t) => t.profesional_id === profesionalId);

  const franjas: Omit<Franja, 'fila'>[] = [];
  const calculada = (
    id: string,
    clase: ClaseFranja,
    tipo: string,
    iniMin: number,
    finMin: number,
    motivo: string | null,
  ) => {
    if (finMin <= iniMin) return;
    franjas.push({
      id: `${id}-${profesionalId}`,
      clase,
      tipo,
      iniMin,
      finMin,
      etiqueta: BLOQUEO_LABELS[tipo] || tipo,
      motivo,
      real: false,
    });
  };

  let abre = rango.iniMin;
  let cierra = rango.finMin;

  if (cerradoTodoElDia) {
    calculada(
      'salon-cerrado',
      'cerrado',
      'salon_cerrado',
      rango.iniMin,
      rango.finMin,
      cierre ? cierre.motivo || 'Festivo' : local('El salón no abre este día'),
    );
  } else if (horarioSalon?.apertura && horarioSalon?.cierre) {
    const a = horaAMinutos(horarioSalon.apertura) as number;
    const c = horaAMinutos(horarioSalon.cierre) as number;
    calculada('salon-antes', 'cerrado', 'salon_cerrado', rango.iniMin, a, local`El salón abre a las ${minutosAHora(a)}`);
    calculada('salon-despues', 'cerrado', 'salon_cerrado', c, rango.finMin, local`El salón cierra a las ${minutosAHora(c)}`);
    abre = Math.max(abre, a);
    cierra = Math.min(cierra, c);
  }

  // Sin horario propio no se pinta nada de jornada: el profesional sigue al salon.
  if (!cerradoTodoElDia && tieneHorario) {
    if (turnosHoy.length === 0) {
      calculada('jornada-libra', 'fuera', 'fuera_jornada', abre, cierra, 'No trabaja este día');
    } else {
      const entra = horaAMinutos(turnosHoy[0].hora_inicio) as number;
      const sale = horaAMinutos(turnosHoy[turnosHoy.length - 1].hora_fin) as number;
      calculada('jornada-ini', 'fuera', 'fuera_jornada', abre, Math.min(entra, cierra), `Entra a las ${minutosAHora(entra)}`);
      calculada('jornada-fin', 'fuera', 'fuera_jornada', Math.max(sale, abre), cierra, `Termina a las ${minutosAHora(sale)}`);
    }
  }

  for (let i = 0; i < turnosHoy.length - 1; i++) {
    const a = horaAMinutos(turnosHoy[i].hora_fin) as number;
    const b = horaAMinutos(turnosHoy[i + 1].hora_inicio) as number;
    calculada(`pausa-${i}`, 'pausa', 'descanso', a, b, 'Pausa de comida');
  }

  const inicioDia = enDia(dia, 0).getTime();
  const finDia = enDia(dia, 24 * 60 - 1).getTime() + 59999;
  for (const b of e.bloqueos) {
    if (b.profesional_id !== profesionalId) continue;
    const bi = new Date(b.inicio).getTime();
    const bf = new Date(b.fin).getTime();
    if (bf < inicioDia || bi > finDia) continue;
    const iniMin = Math.max(rango.iniMin, minutosEnDia(b.inicio, dia));
    const finMin = Math.min(rango.finMin, minutosEnDia(b.fin, dia));
    if (finMin <= iniMin) continue;
    const tipo = b.tipo || 'bloqueo';
    franjas.push({
      id: b.id,
      clase: claseDeBloqueo(tipo),
      tipo,
      iniMin,
      finMin,
      etiqueta: BLOQUEO_LABELS[tipo] || tipo,
      motivo: b.motivo ?? null,
      real: true,
    });
  }

  // Lo de fondo primero: el velo de cerrado debajo y los bloqueos reales encima.
  const peso: Record<ClaseFranja, number> = { cerrado: 0, fuera: 1, pausa: 2, bloqueo: 3, reserva: 4 };
  const ordenadas = franjas.sort((a, b) => peso[a.clase] - peso[b.clase] || a.iniMin - b.iniMin);
  return ordenadas.map((f, i) => ({
    ...f,
    fila: ordenadas.slice(0, i).filter(
      (o) => o.clase !== 'cerrado' && o.clase !== 'fuera' && o.iniMin < f.finMin && o.finMin > f.iniMin,
    ).length,
  }));
}

/** Franja que pisa un tramo, si la hay. Sirve para avisar al soltar una cita. */
export function franjaEn(franjas: Franja[], iniMin: number, finMin: number): Franja | null {
  // Lo mas concreto gana: un bloqueo real dice mas que "fuera de jornada".
  for (let i = franjas.length - 1; i >= 0; i--) {
    const f = franjas[i];
    if (f.iniMin < finMin && f.finMin > iniMin) return f;
  }
  return null;
}

/**
 * La cita cae, aunque sea en parte, en horas cerradas o fuera del turno de su profesional.
 * Hay que verla: es una clienta citada a una hora en la que nadie la va a atender.
 */
export function fueraDeHorario(iniMin: number, finMin: number, franjas: Franja[]): boolean {
  return franjas.some((f) => (f.clase === 'cerrado' || f.clase === 'fuera') && f.iniMin < finMin && f.finMin > iniMin);
}
