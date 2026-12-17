// El reposo es lo que hace a Mecha distinta: mientras el tinte actua, en ese hueco cabe
// otra cita. Y falla por una razon concreta: nadie rellena 81 formularios a mano. El
// unico salon real tenia 7 de 81 servicios con reposo. Por eso la puesta en marcha no
// lo pregunta: lo propone, se ve en la lista y la duena lo corrige si no le cuadra.
//
// Esta tabla sale de las mismas referencias del sector que usa tecnificar-catalogo. Va
// en el cliente a proposito: responde al instante, sin red y sin gastar nada. La IA
// afina despues (propuestaATramos) cuando responde; si no responde, esto ya funciona.

import type { PropuestaTiempos, ServicioBorrador } from './tipos';

export interface Tramos {
  antes: number;
  reposo: number;
  despues: number;
}

interface Receta extends Tramos {
  patron: RegExp;
}

const RECETAS: Receta[] = [
  { patron: /balayage|babylight|baby light|airtouch|air touch|contouring|ombre|californian/, antes: 60, reposo: 45, despues: 35 },
  { patron: /mecha|reflejo|highlight/, antes: 50, reposo: 35, despues: 30 },
  { patron: /decolora/, antes: 50, reposo: 40, despues: 30 },
  { patron: /matiz|toner|bano de color/, antes: 15, reposo: 15, despues: 10 },
  { patron: /keratina|alisado|nanoplastia|botox capilar/, antes: 40, reposo: 30, despues: 45 },
  { patron: /permanente|moldeador/, antes: 40, reposo: 25, despues: 30 },
  { patron: /olaplex|k18|reconstruc/, antes: 10, reposo: 15, despues: 10 },
  { patron: /tinte|color|raiz|raices|canas/, antes: 25, reposo: 35, despues: 15 },
];

// Lo que suena a color pero no tiene reposo quimico que libere al profesional.
const SIN_REPOSO = /\bunas?\b|manicur|pedicur|esmalt|pesta|ceja|depil|maquill|asesor|consulta|barba/;

export function normalizarTexto(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ñ/g, 'n')
    .replace(/\s+/g, ' ')
    .trim();
}

const redondear5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);

// Reparte la duracion de la carta entre los tramos, sin cambiarla: la duena no quiere
// que sus citas duren mas de golpe, quiere saber donde esta el hueco.
export function proponerTramos(nombre: string, minutos?: number | null): Tramos | null {
  const n = normalizarTexto(nombre);
  if (SIN_REPOSO.test(n)) return null;
  const receta = RECETAS.find((r) => r.patron.test(n));
  if (!receta) return null;
  const base = receta.antes + receta.reposo + receta.despues;
  if (!minutos || minutos <= 0) return { antes: receta.antes, reposo: receta.reposo, despues: receta.despues };
  // Una carta que dice 30 min para un tinte es un retoque o un error. Mejor no inventar.
  if (minutos < base * 0.6) return null;
  const factor = minutos / base;
  const antes = redondear5(receta.antes * factor);
  const reposo = redondear5(receta.reposo * factor);
  const despues = minutos - antes - reposo;
  if (despues < 0) return null;
  return { antes, reposo, despues };
}

// Lo que dice la edge, llevado a los tres tramos. Si trae secuencia, manda la secuencia;
// se suma lo anterior y lo posterior al primer reposo para no perder minutos.
export function propuestaATramos(p: PropuestaTiempos, minutos: number): Tramos | null {
  if (Array.isArray(p.fases) && p.fases.length > 0) {
    const i = p.fases.findIndex((f) => f.tipo === 'reposo');
    if (i < 0) return null;
    const suma = (fs: { min: number }[]) => fs.reduce((t, f) => t + f.min, 0);
    const antes = suma(p.fases.slice(0, i));
    const reposo = p.fases[i].min;
    if (antes <= 0 || reposo <= 0) return null;
    const despues = Math.max(0, minutos - antes - reposo);
    return ajustarAlTotal({ antes, reposo, despues: despues || suma(p.fases.slice(i + 1)) }, minutos);
  }
  const reposo = Math.round(p.duracion_espera_min);
  const antes = Math.round(p.duracion_activa_min);
  if (reposo <= 0 || antes <= 0) return null;
  return ajustarAlTotal({ antes, reposo, despues: Math.max(0, minutos - antes - reposo) }, minutos);
}

// Los tres tramos siempre suman la duracion de la lista. Si la propuesta se pasa, cede
// el tramo final; si aun asi no cabe, no hay propuesta.
function ajustarAlTotal(t: Tramos, minutos: number): Tramos | null {
  const sobra = t.antes + t.reposo + t.despues - minutos;
  if (sobra <= 0) return { ...t, despues: t.despues - sobra };
  const despues = t.despues - sobra;
  return despues >= 0 ? { ...t, despues } : null;
}

export function conTramos(s: ServicioBorrador, t: Tramos | null, origen: ServicioBorrador['reposoOrigen']): ServicioBorrador {
  if (!t || t.reposo <= 0) return { ...s, antes: null, reposo: null, despues: null, reposoOrigen: null };
  return {
    ...s,
    minutos: t.antes + t.reposo + t.despues,
    antes: t.antes,
    reposo: t.reposo,
    despues: t.despues,
    reposoOrigen: origen,
  };
}

// Las tres columnas de `servicios`. Sin reposo, toda la duracion es trabajo.
export function columnasDuracion(s: ServicioBorrador): {
  duracion_activa_min: number;
  duracion_espera_min: number;
  duracion_activa_extra_min: number;
} {
  const conReposo = (s.reposo ?? 0) > 0 && (s.antes ?? 0) > 0;
  return {
    duracion_activa_min: conReposo ? (s.antes as number) : s.minutos,
    duracion_espera_min: conReposo ? (s.reposo as number) : 0,
    duracion_activa_extra_min: conReposo ? (s.despues ?? 0) : 0,
  };
}
