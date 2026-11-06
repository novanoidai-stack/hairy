// Estirar una cita desde su borde inferior para cambiar la duracion.
//
// Es nuevo: antes solo se podia repartir tiempo entre fases. Se escriben las
// marcas de `citas`; el trigger `resync_fases_de_cita` rehace las fases desde
// ellas, igual que cuando se mueve una cita.
//
// Lo que se alarga es el ULTIMO tramo:
//   - sin reposo, la cita entera (las tres marcas siguen siendo iguales);
//   - con reposo y parte final, la parte final;
//   - con reposo al final, el reposo: la cita acaba cuando acaba el reposo.

import { bloqueaSolape } from '../constants.ts';
import { chocaActivaActiva, fasesDe, type CitaRetraso, type Fases } from '../retrasos.ts';
import type { Solapamiento } from './ajustes.ts';
import { ocupacionDe, veredictoSolape } from './solapamiento.ts';
import { franjaEn, type Franja } from './franjas.ts';
import { horaDe, minutosEnDia, MINUTO_MS } from './tiempo.ts';
import type { CitaMovible } from './soltar.ts';

export const PASO_ESTIRAR_MIN = 5;
export const DURACION_MINIMA_MIN = 5;

const ms = (iso: string) => new Date(iso).getTime();

export interface PayloadEstirar {
  fin: string;
  fin_activa?: string | null;
  fin_espera?: string | null;
}

/** Lo mas arriba que puede llegar el borde sin comerse los tramos anteriores. */
export function finMinimoMs(c: CitaMovible): number {
  const fin = ms(c.fin);
  const finEspera = c.fin_espera ? ms(c.fin_espera) : null;
  const finActiva = c.fin_activa ? ms(c.fin_activa) : null;
  const hayReposo = finEspera != null && finActiva != null && finEspera > finActiva;
  if (hayReposo && (finEspera as number) < fin) return (finEspera as number) + DURACION_MINIMA_MIN * MINUTO_MS;
  if (hayReposo) return (finActiva as number) + DURACION_MINIMA_MIN * MINUTO_MS;
  return ms(c.inicio) + DURACION_MINIMA_MIN * MINUTO_MS;
}

export function payloadEstirar(c: CitaMovible, finMs: number): PayloadEstirar {
  const fin = new Date(finMs).toISOString();
  const finViejo = ms(c.fin);
  const payload: PayloadEstirar = { fin };
  // Las marcas que coincidian con el fin se mueven con el: si no, una cita sin
  // reposo se quedaria con un reposo inventado entre el fin viejo y el nuevo.
  if (c.fin_activa && ms(c.fin_activa) === finViejo) payload.fin_activa = fin;
  if (c.fin_espera && ms(c.fin_espera) === finViejo) payload.fin_espera = fin;
  return payload;
}

export type DecisionEstirar =
  | { tipo: 'sin_cambio' }
  | { tipo: 'ok'; payload: PayloadEstirar; finMs: number }
  | { tipo: 'aviso_franja'; motivo: string; payload: PayloadEstirar; finMs: number }
  /** Solo con `solapamiento: siempre`. Pisa a otra: se puede forzar con aviso. */
  | { tipo: 'aviso_solape'; motivo: string; payload: PayloadEstirar; finMs: number }
  | { tipo: 'rechazo'; mensaje: string };

export interface EntradaEstirar<C extends CitaMovible> {
  cita: C;
  finMs: number;
  dia: Date;
  citas: C[];
  franjas: Franja[];
  cierreMs: number;
  solapamiento?: Solapamiento;
}

export function decidirEstirado<C extends CitaMovible>(e: EntradaEstirar<C>): DecisionEstirar {
  const { cita, dia } = e;
  const politica = e.solapamiento ?? 'siempre';
  const finMs = Math.max(e.finMs, finMinimoMs(cita));
  if (finMs === ms(cita.fin)) return { tipo: 'sin_cambio' };

  const payload = payloadEstirar(cita, finMs);
  const f: Fases = fasesDe({ ...cita, ...payload, cita_fases: null } as unknown as CitaRetraso);
  const otras = e.citas.filter(
    (c) => c.id !== cita.id && c.profesional_id === cita.profesional_id && bloqueaSolape(c.estado),
  );
  const fasesOtras = otras.map((o) => fasesDe(o as unknown as CitaRetraso));
  const veredicto = veredictoSolape(politica, ocupacionDe(f, fasesOtras));
  if (!veredicto.permitido) {
    const choque =
      otras.find((o, i) => chocaActivaActiva(f, fasesOtras[i])) ??
      otras.find((_, i) => f.ini < fasesOtras[i].fin && fasesOtras[i].ini < f.fin);
    const mensaje = choque ? `A las ${horaDe(choque.inicio)} empieza otra cita.` : 'Choca con otra cita.';
    return veredicto.forzable
      ? { tipo: 'aviso_solape', motivo: mensaje, payload, finMs }
      : { tipo: 'rechazo', mensaje: `No cabe. ${mensaje}` };
  }

  if (finMs > e.cierreMs) {
    return {
      tipo: 'aviso_franja',
      motivo: `Terminaría a las ${horaDe(finMs)}, después del cierre (${horaDe(e.cierreMs)})`,
      payload,
      finMs,
    };
  }
  const franja = franjaEn(e.franjas, minutosEnDia(ms(cita.fin), dia), minutosEnDia(finMs, dia));
  if (franja && finMs > ms(cita.fin)) {
    return { tipo: 'aviso_franja', motivo: franja.motivo || franja.etiqueta, payload, finMs };
  }
  return { tipo: 'ok', payload, finMs };
}
