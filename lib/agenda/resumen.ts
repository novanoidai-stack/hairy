// Cifras del dia. Antes vivian sueltas en el componente; las usa el resumen que sale
// al pulsar la fecha.

import { CITA_STATUS, bloqueaSolape } from '../constants.ts';
import { MINUTO_MS } from './tiempo.ts';
import { repososDeCita, type CitaConFases } from './reposos.ts';

export interface CitaResumen extends CitaConFases {
  id: string;
  estado?: string | null;
  profesional_id?: string | null;
}

export interface UsoReposo {
  totalMin: number;
  usadoMin: number;
}

const ms = (iso: string) => new Date(iso).getTime();

/**
 * Tiempo muerto aprovechado por profesional (RN-AG-073-074). Solo citas confirmadas;
 * las que estan anidadas en el reposo de otra no suman su propio reposo, o se
 * contaria dos veces el mismo rato.
 */
export function usoDeReposos(citasDia: CitaResumen[]): Record<string, UsoReposo> {
  const porProf = new Map<string, CitaResumen[]>();
  for (const c of citasDia) {
    if (c.estado !== CITA_STATUS.CONFIRMADA || !c.profesional_id) continue;
    const lista = porProf.get(c.profesional_id) ?? [];
    lista.push(c);
    porProf.set(c.profesional_id, lista);
  }

  const res: Record<string, UsoReposo> = {};
  for (const [prof, citas] of porProf) {
    let total = 0;
    let usado = 0;
    for (const c of citas) {
      const dentroDeOtra = citas.some(
        (h) =>
          h.id !== c.id &&
          repososDeCita(h).some((r) => ms(c.inicio) >= r.iniMs && ms(c.inicio) < r.finMs),
      );
      if (dentroDeOtra) continue;
      for (const r of repososDeCita(c)) {
        total += (r.finMs - r.iniMs) / MINUTO_MS;
        for (const d of citas) {
          if (d.id === c.id) continue;
          usado += Math.max(0, Math.min(ms(d.fin), r.finMs) - Math.max(ms(d.inicio), r.iniMs)) / MINUTO_MS;
        }
      }
    }
    if (total > 0) res[prof] = { totalMin: total, usadoMin: Math.min(usado, total) };
  }
  return res;
}

export function usoGlobalDeReposos(uso: Record<string, UsoReposo>): (UsoReposo & { pct: number }) | null {
  let totalMin = 0;
  let usadoMin = 0;
  for (const v of Object.values(uso)) {
    totalMin += v.totalMin;
    usadoMin += v.usadoMin;
  }
  return totalMin > 0 ? { totalMin, usadoMin, pct: Math.round((usadoMin / totalMin) * 100) } : null;
}

export interface PicoReposos {
  clientas: number;
  inicioMs: number;
}

/**
 * El momento con mas clientas en reposo a la vez de una persona. Cada tinte reposando
 * es alguien a quien hay que volver a tiempo: a partir de cierto numero no se llega.
 */
export function picoDeReposos(citas: CitaResumen[]): PicoReposos {
  const marcas: { ms: number; delta: number }[] = [];
  for (const c of citas) {
    if (!bloqueaSolape(c.estado)) continue;
    for (const r of repososDeCita(c)) {
      marcas.push({ ms: r.iniMs, delta: 1 }, { ms: r.finMs, delta: -1 });
    }
  }
  // A igual instante se cierra antes de abrir: dos reposos seguidos no coinciden.
  marcas.sort((a, b) => a.ms - b.ms || a.delta - b.delta);
  let actual = 0;
  let pico: PicoReposos = { clientas: 0, inicioMs: 0 };
  for (const m of marcas) {
    actual += m.delta;
    if (actual > pico.clientas) pico = { clientas: actual, inicioMs: m.ms };
  }
  return pico;
}

/** Quien pasa del umbral de `alertaReposoUmbral`. "Mas de N", no "N o mas". */
export function alertasDeReposo(
  citas: CitaResumen[],
  umbral: number,
): Map<string, PicoReposos> {
  const porProf = new Map<string, CitaResumen[]>();
  for (const c of citas) {
    if (!c.profesional_id) continue;
    const lista = porProf.get(c.profesional_id) ?? [];
    lista.push(c);
    porProf.set(c.profesional_id, lista);
  }
  const res = new Map<string, PicoReposos>();
  for (const [prof, lista] of porProf) {
    const pico = picoDeReposos(lista);
    if (pico.clientas > umbral) res.set(prof, pico);
  }
  return res;
}
