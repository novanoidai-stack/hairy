// Los tramos de una cita: lo que se pinta dentro de la tarjeta.
//
// Una cita no es un bloque macizo: se trabaja, reposa y se vuelve a trabajar. Hay
// dos fuentes y hay que leer las dos:
//   - `cita_fases`, que desde el paso 4 es la fuente de verdad y admite varios
//     reposos;
//   - las cuatro marcas clasicas, para las citas que aun no traen fases.
//
// Este fichero es el unico sitio que decide eso. Antes habia dos copias casi
// iguales dentro de la tarjeta, y el repartidor de carriles solo miraba el primer
// reposo: una cita metida en el SEGUNDO reposo de un tinte se trataba como una
// cita normal y partia la columna en dos.

import { MINUTO_MS } from './tiempo.ts';

export type TipoTramo = 'activa' | 'reposo' | 'transicion';

export interface TramoCita {
  tipo: TipoTramo;
  iniMs: number;
  finMs: number;
  etiqueta: string | null;
  /** Id de la fila de `cita_fases`. Null en las citas sin fases. */
  faseId: string | null;
  orden: number;
  iniciadaAt: string | null;
  cerradaAt: string | null;
}

export interface FaseCruda {
  id?: string | null;
  orden?: number | null;
  tipo?: string | null;
  inicio: string;
  fin: string;
  etiqueta?: string | null;
  iniciada_at?: string | null;
  cerrada_at?: string | null;
}

export interface CitaConFases {
  inicio: string;
  fin: string;
  fin_activa?: string | null;
  fin_espera?: string | null;
  cita_fases?: FaseCruda[] | null;
  fases?: FaseCruda[] | null;
}

function tramoClasico(tipo: TipoTramo, iniMs: number, finMs: number, orden: number): TramoCita {
  return { tipo, iniMs, finMs, etiqueta: null, faseId: null, orden, iniciadaAt: null, cerradaAt: null };
}

/**
 * Tramos de una cita en orden. Nunca devuelve tramos vacios.
 *
 * Las fases pueden llegar desfasadas un instante: al mover una cita las marcas
 * cambian en cuanto se suelta y las fases llegan despues por Realtime. Se anclan
 * a `inicio` para que el reposo se mueva con la tarjeta y no se quede pintado
 * donde estaba, y el ultimo tramo se recorta al `fin` de la cita.
 */
export function tramosDeCita(c: CitaConFases): TramoCita[] {
  const ini = new Date(c.inicio).getTime();
  const fin = new Date(c.fin).getTime();
  const lista = c.cita_fases ?? c.fases ?? [];

  if (Array.isArray(lista) && lista.length > 0) {
    const ordenadas = [...lista].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
    const desfase = ini - new Date(ordenadas[0].inicio).getTime();
    const tramos = ordenadas.map((f, i): TramoCita => ({
      tipo: f.tipo === 'reposo' || f.tipo === 'transicion' ? f.tipo : 'activa',
      iniMs: new Date(f.inicio).getTime() + desfase,
      finMs: new Date(f.fin).getTime() + desfase,
      etiqueta: f.etiqueta ?? null,
      faseId: f.id ?? null,
      orden: f.orden ?? i + 1,
      iniciadaAt: f.iniciada_at ?? null,
      cerradaAt: f.cerrada_at ?? null,
    }));
    const ultimo = tramos[tramos.length - 1];
    if (ultimo.finMs !== fin && fin > ultimo.iniMs) ultimo.finMs = fin;
    return tramos.filter((t) => t.finMs > t.iniMs);
  }

  // Sin `fin_espera` no se puede afirmar que haya reposo: la cita ocupa entera.
  const finA = c.fin_activa ? new Date(c.fin_activa).getTime() : fin;
  const finE = c.fin_espera ? new Date(c.fin_espera).getTime() : finA;
  if (finE <= finA) return fin > ini ? [tramoClasico('activa', ini, fin, 1)] : [];

  const tramos: TramoCita[] = [];
  if (finA > ini) tramos.push(tramoClasico('activa', ini, finA, 1));
  tramos.push(tramoClasico('reposo', finA, finE, 2));
  if (fin > finE) tramos.push(tramoClasico('activa', finE, fin, 3));
  return tramos;
}

export function repososDeCita(c: CitaConFases): TramoCita[] {
  return tramosDeCita(c).filter((t) => t.tipo === 'reposo');
}

export interface HuecoReposo {
  iniMs: number;
  finMs: number;
  minutos: number;
}

/**
 * Lo que queda libre de un reposo con unas citas dentro. Por debajo de 5 minutos
 * no se ofrece: ahi no cabe nada y solo seria ruido.
 */
export function huecosLibresDeReposo(
  reposo: { iniMs: number; finMs: number },
  ocupados: [number, number][],
  minimoMin = 5,
): HuecoReposo[] {
  const libres: HuecoReposo[] = [];
  const agregar = (a: number, b: number) => {
    const minutos = Math.round((b - a) / MINUTO_MS);
    if (minutos >= minimoMin) libres.push({ iniMs: a, finMs: b, minutos });
  };
  let cursor = reposo.iniMs;
  for (const [ini, fin] of [...ocupados].sort((a, b) => a[0] - b[0])) {
    if (ini > cursor) agregar(cursor, Math.min(ini, reposo.finMs));
    cursor = Math.max(cursor, fin);
    if (cursor >= reposo.finMs) return libres;
  }
  if (cursor < reposo.finMs) agregar(cursor, reposo.finMs);
  return libres;
}

/** La fase de reposo que se esta cronometrando ahora (Spec 4). */
export function reposoEnMarcha(tramos: TramoCita[]): TramoCita | null {
  return tramos.find((t) => t.tipo === 'reposo' && !!t.iniciadaAt && !t.cerradaAt) ?? null;
}

/** Minutos que le quedan al reloj de reposo. Negativo: se ha pasado. */
export function minutosRestantesReposo(tramo: TramoCita, nowMs: number): number {
  const plan = tramo.finMs - tramo.iniMs;
  const pasado = nowMs - new Date(tramo.iniciadaAt as string).getTime();
  return Math.round((plan - pasado) / MINUTO_MS);
}
