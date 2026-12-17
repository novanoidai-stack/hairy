// Que horas se pueden ofrecer para una cita de un profesional un dia concreto.
//
// Sale tal cual de la rejilla de horas de NewCitaModal, que la calculaba dentro
// del JSX en tres pasadas con la misma regla copiada. La logica no cambia: horas
// de los turnos reales donde la cita cabe entera (RN-EQ-020), mas el final exacto
// de cada tiempo activo para aprovechar un reposo (RN-AG-070/071). Lo unico nuevo
// es poder preguntar por lo que queda despues de ahora.
import { isTimeSlotOccupied, type Cita as CitaOcupa } from '../utils/appointment.ts';
import { cabeEnAlgunaFranja, slotsQueCaben, type Franja } from '../horariosFranjas.ts';
import { sigueViva } from '../constants.ts';
import { fechaConHora, hhmm, totalMin, type BloqueoAgenda, type CitaDia, type Tiempos, MIN } from './reglasCita.ts';
import type { ModoSolapamiento } from './solapamiento.ts';

export interface EntradaHoras {
  dia: Date;
  profesionalId: string;
  /** Turnos del profesional ese dia. Vacio = sin turno configurado. */
  franjas: Franja[];
  /** Ventana del salon, para quien no tiene turno ese dia. */
  ventanaSalon: Franja;
  tiempos: Tiempos;
  /** Todo lo que ocupa hueco ese dia (pendiente, confirmada y completada). */
  citas: CitaDia[];
  bloqueos: BloqueoAgenda[];
  intervaloMin?: number;
  /** La cita que se esta moviendo: no se estorba a si misma. */
  excluirId?: string;
  /** Ajuste del salon. Solo `nunca` cambia lo que se ofrece. */
  modo?: ModoSolapamiento;
}

export interface HoraOfrecida {
  hora: string;
  /** Cae dentro del reposo de otra cita: es el hueco que nadie mas aprovecha. */
  reposo: boolean;
  /** Solo la tapa una cita ya terminada: se enseña, pero no se puede elegir. */
  terminada: boolean;
}

export interface ResultadoHoras {
  horas: HoraOfrecida[];
  /** Horas elegibles dentro de un reposo. */
  huecosReposo: number;
  /** La cita no cabe en ningun turno de ese dia. */
  noCabe: boolean;
  /** El profesional no tiene turno ese dia y se ha usado la ventana del salon. */
  sinTurno: boolean;
}

function pisa(
  inicio: Date,
  t: Tiempos,
  citas: CitaDia[],
  profesionalId: string,
  excluirId?: string,
): boolean {
  const lista = citas as unknown as CitaOcupa[];
  const finActiva = new Date(inicio.getTime() + t.activo * MIN);
  if (isTimeSlotOccupied(inicio, finActiva, lista, profesionalId, excluirId)) return true;
  if (t.activo2 <= 0) return false;
  const inicioFase2 = new Date(inicio.getTime() + (t.activo + t.espera) * MIN);
  const fin = new Date(inicio.getTime() + totalMin(t) * MIN);
  return isTimeSlotOccupied(inicioFase2, fin, lista, profesionalId, excluirId);
}

function coincide(inicio: Date, fin: Date, citas: CitaDia[], profesionalId: string): boolean {
  return citas.some(
    (c) =>
      c.profesional_id === profesionalId &&
      new Date(c.inicio) < fin &&
      new Date(c.fin) > inicio,
  );
}

export function horasDisponibles(e: EntradaHoras): ResultadoHoras {
  const { dia, profesionalId, tiempos, citas, bloqueos, excluirId } = e;
  // Con `nunca` un reposo no es un hueco: la cita no puede coincidir con otra en
  // ningun momento, ni en el reposo de la otra ni en el suyo.
  const sinReposos = e.modo === 'nunca';
  const sinTurno = e.franjas.length === 0;
  const franjas = sinTurno ? [e.ventanaSalon] : e.franjas;
  const total = totalMin(tiempos);
  const base = slotsQueCaben(franjas, total, e.intervaloMin ?? 15);
  if (base.length === 0) return { horas: [], huecosReposo: 0, noCabe: true, sinTurno };

  // Solo las citas VIVAS ofrecen hueco de reposo: el reposo de una cita que ya
  // termino no es un sitio donde encajar nada.
  const vivas = citas.filter((c) => sigueViva(c.estado) && c.id !== excluirId);
  const delProfesional = vivas.filter(
    (c) => c.profesional_id === profesionalId && !!c.fin_activa && !!c.fin_espera,
  );

  // El final exacto del tiempo activo, aunque no caiga en multiplo de 15.
  const conjunto = new Set(base);
  const extra: string[] = [];
  for (const c of sinReposos ? [] : delProfesional) {
    const finActiva = new Date(c.fin_activa as string);
    const finEspera = new Date(c.fin_espera as string);
    if (finActiva.getTime() + tiempos.activo * MIN > finEspera.getTime()) continue;
    const minutos = finActiva.getHours() * 60 + finActiva.getMinutes();
    // El hueco de reposo no es excusa para salirse por el final de la jornada.
    if (!cabeEnAlgunaFranja(franjas, minutos, total)) continue;
    const hora = hhmm(finActiva);
    if (!conjunto.has(hora)) {
      conjunto.add(hora);
      extra.push(hora);
    }
  }

  const horas: HoraOfrecida[] = [];
  for (const hora of [...base, ...extra].sort()) {
    const inicio = fechaConHora(dia, hora);
    const fin = new Date(inicio.getTime() + total * MIN);
    if (pisa(inicio, tiempos, vivas, profesionalId)) continue;
    if (sinReposos && coincide(inicio, fin, vivas, profesionalId)) continue;
    const ausente = bloqueos.some(
      (b) =>
        (!b.profesional_id || b.profesional_id === profesionalId) &&
        new Date(b.inicio) < fin &&
        new Date(b.fin) > inicio,
    );
    if (ausente) continue;
    const finActiva = new Date(inicio.getTime() + tiempos.activo * MIN);
    const reposo = delProfesional.some(
      (c) => inicio >= new Date(c.fin_activa as string) && finActiva <= new Date(c.fin_espera as string),
    );
    horas.push({
      hora,
      reposo,
      terminada: pisa(inicio, tiempos, citas, profesionalId, excluirId),
    });
  }

  return {
    horas,
    huecosReposo: horas.filter((h) => h.reposo && !h.terminada).length,
    noCabe: false,
    sinTurno,
  };
}

/**
 * Las horas que tiene sentido sugerir: elegibles y a partir de un momento. Para
 * pasar por delante lo que aprovecha un reposo, ese es el hueco que no se ve.
 */
export function horasSugeridas(
  horas: HoraOfrecida[],
  desdeHora: string | null,
  limite = 6,
): HoraOfrecida[] {
  const elegibles = horas.filter((h) => !h.terminada && (!desdeHora || h.hora >= desdeHora));
  return elegibles.slice(0, limite);
}

/** La hora libre mas cercana a la pedida, antes o despues. */
export function horaLibreMasCercana(horas: HoraOfrecida[], pedida: string): string | null {
  const minutos = (h: string) => {
    const [a, b] = h.split(':').map(Number);
    return a * 60 + b;
  };
  let mejor: string | null = null;
  let distancia = Number.POSITIVE_INFINITY;
  for (const h of horas) {
    if (h.terminada || h.hora === pedida) continue;
    const d = Math.abs(minutos(h.hora) - minutos(pedida));
    if (d < distancia) {
      distancia = d;
      mejor = h.hora;
    }
  }
  return mejor;
}

export interface ReposoContexto {
  reposoInicio: string;
  reposoFin: string;
  duracionReposoMin: number;
}

export interface EncajeReposo {
  /** Minutos del reposo que quedan desde la hora elegida. */
  disponibleMin: number;
  /** Minutos que se pasa, o 0. */
  sobraMin: number;
  /** Minutos libres que quedarian, o 0. */
  libreMin: number;
  /** Ocupacion del hueco, 0-100. */
  porcentaje: number;
}

/** Cuanto ocupa una cita del reposo que le queda desde su hora. */
export function encajeEnReposo(
  ctx: ReposoContexto,
  inicio: Date | null,
  duracionMin: number,
): EncajeReposo {
  const disponibleMin = inicio
    ? Math.max(0, Math.round((new Date(ctx.reposoFin).getTime() - inicio.getTime()) / MIN))
    : ctx.duracionReposoMin;
  const sobraMin = Math.max(0, duracionMin - disponibleMin);
  return {
    disponibleMin,
    sobraMin,
    libreMin: Math.max(0, disponibleMin - duracionMin),
    porcentaje: disponibleMin > 0 ? Math.min(100, Math.round((duracionMin / disponibleMin) * 100)) : 100,
  };
}
