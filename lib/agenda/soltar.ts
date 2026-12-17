// Que pasa al soltar una cita en otro sitio.
//
// Es la decision que vivia dentro del `onUp` de Timeline.web.tsx, sacada a una
// funcion pura. Se llama tambien mientras se arrastra, en cada cambio de hueco,
// para que el fantasma diga ANTES de soltar si cabe: es lo que permite un rechazo
// claro en vez de un error despues.
//
// Lo que ha cambiado respecto a la version dentro del componente, y por que:
//   - Se decide sobre TODAS las citas del dia. Antes llegaba la lista filtrada, asi
//     que con un filtro puesto la agenda creia libre un hueco ocupado.
//   - Solo cuentan las citas que ocupan hueco (`bloqueaSolape`). Antes una cancelada
//     visible o un no-show rechazaban la suelta en un hueco que estaba libre.
//   - Si hay solape manda el solape. Antes un bloqueo cortaba la decision antes de
//     mirarlo, y "Mover igualmente" lo mandaba a la BD sin comprobar nada.
//   - El cierre es el real del dia y es un aviso, igual que un bloqueo: una cita
//     que cruza el cierre existe y el salon tiene que poder moverla.
//   - Una cita con varios reposos se compara con todos sus tramos, no solo con el
//     primero.
//
// Hasta donde se puede pisar lo decide el ajuste `solapamiento`, con la regla unica de
// lib/agenda/solapamiento.ts: la misma al crear, mover y soltar.
//
// La comprobacion contra la BD justo antes de escribir sigue siendo del llamador
// (pisaOtraCitaAlSoltar): esto decide con la foto local.

import { bloqueaSolape } from '../constants.ts';
import {
  chocaActivaActiva,
  fasesDe,
  mejorAlternativaSlot,
  ventanasActivas,
  type CitaRetraso,
  type Fases,
} from '../retrasos.ts';
import type { Solapamiento } from './ajustes.ts';
import { ocupacionDe, veredictoSolape } from './solapamiento.ts';
import { franjaEn, type Franja } from './franjas.ts';
import { horaDe, minutosEnDia, MINUTO_MS } from './tiempo.ts';
import { repososDeCita, type CitaConFases } from './reposos.ts';

export interface CitaMovible extends CitaConFases {
  id: string;
  profesional_id: string;
  estado?: string | null;
  cliente_id?: string | null;
}

export interface PayloadMover {
  inicio: string;
  fin: string;
  fin_activa: string | null;
  fin_espera: string | null;
  profesional_id: string;
}

export interface Colocacion {
  inicioMs: number;
  finActivaMs: number;
  finEsperaMs: number;
  finMs: number;
}

const ms = (iso: string) => new Date(iso).getTime();

/** Las cuatro marcas de la cita si empezara en `inicioMs`. */
export function colocarEn(c: CitaMovible, inicioMs: number): Colocacion {
  const ini = ms(c.inicio);
  const fin = ms(c.fin);
  const durMs = fin - ini;
  const activaMs = c.fin_activa ? ms(c.fin_activa) - ini : durMs;
  const esperaMs = c.fin_activa && c.fin_espera ? ms(c.fin_espera) - ms(c.fin_activa) : 0;
  return {
    inicioMs,
    finActivaMs: inicioMs + activaMs,
    finEsperaMs: inicioMs + activaMs + esperaMs,
    finMs: inicioMs + durMs,
  };
}

export function payloadDe(c: CitaMovible, col: Colocacion, profesionalId: string): PayloadMover {
  return {
    inicio: new Date(col.inicioMs).toISOString(),
    fin: new Date(col.finMs).toISOString(),
    fin_activa: c.fin_activa ? new Date(col.finActivaMs).toISOString() : null,
    fin_espera: c.fin_espera ? new Date(col.finEsperaMs).toISOString() : null,
    profesional_id: profesionalId,
  };
}

/** Marcas para `pisaOtraCitaAlSoltar`, igual que las leera `fasesDe` de la fila ya guardada. */
export function candidataDe(c: CitaMovible, col: Colocacion) {
  const finActiva = c.fin_activa ? col.finActivaMs : col.finMs;
  const finEspera = c.fin_espera ? col.finEsperaMs : finActiva;
  const antes = Number((c as { traslado_antes_min?: number | null }).traslado_antes_min) || 0;
  const despues = Number((c as { traslado_despues_min?: number | null }).traslado_despues_min) || 0;
  return {
    inicio: new Date(col.inicioMs),
    finActiva: new Date(finActiva),
    finEspera: new Date(finEspera),
    fin: new Date(col.finMs),
    // Una cita a domicilio se lleva su trayecto a donde se suelte.
    ...(antes ? { trasladoAntesMin: antes } : {}),
    ...(despues ? { trasladoDespuesMin: despues } : {}),
  };
}

function ocupantes<C extends CitaMovible>(citas: C[], profesionalId: string, citaId: string): C[] {
  return citas.filter(
    (c) => c.id !== citaId && c.profesional_id === profesionalId && bloqueaSolape(c.estado),
  );
}

const fasesDeCita = (c: CitaMovible): Fases => fasesDe(c as unknown as CitaRetraso);

// `reubicar` de lib/retrasos pierde las fases multiples: una cita con dos reposos
// pasaria a compararse como si solo tuviera uno. Aqui se desplazan todas.
function fasesEn(c: CitaMovible, inicioMs: number): Fases {
  const f = fasesDeCita(c);
  const d = inicioMs - f.ini;
  return {
    ...f,
    ini: f.ini + d,
    finA: f.finA + d,
    finE: f.finE + d,
    fin: f.fin + d,
    fasesMultiples: f.fasesMultiples?.map(([a, b]) => [a + d, b + d] as [number, number]),
  };
}

function cabeAhi(f: Fases, otras: CitaMovible[], politica: Solapamiento): boolean {
  return veredictoSolape(politica, ocupacionDe(f, otras.map(fasesDeCita))).permitido;
}

/** La cita con la que choca: por el trabajo y, si no, por el tiempo (`nunca`). */
function conQuienChoca<C extends CitaMovible>(f: Fases, otras: C[]): C | null {
  return (
    otras.find((o) => chocaActivaActiva(f, fasesDeCita(o))) ??
    otras.find((o) => {
      const x = fasesDeCita(o);
      return f.ini < x.fin && x.ini < f.fin;
    }) ??
    null
  );
}

/** Reposo de una cita del profesional destino que contiene ese instante. */
export function reposoEn<C extends CitaMovible>(
  instanteMs: number,
  citas: C[],
  profesionalId: string,
  citaId: string,
): { host: C; iniMs: number; finMs: number } | null {
  for (const c of ocupantes(citas, profesionalId, citaId)) {
    for (const r of repososDeCita(c)) {
      if (instanteMs >= r.iniMs && instanteMs < r.finMs) return { host: c, iniMs: r.iniMs, finMs: r.finMs };
    }
  }
  return null;
}

/**
 * Encaje en reposo: si el punto de suelta cae dentro del reposo de otra cita, el
 * paso pasa a 5 minutos y se ajusta para que la parte activa quepa en el hueco.
 * Con el paso de 15 la cita quedaba descolgada y no encajaba.
 */
export function ajustarAlReposo<C extends CitaMovible>(
  cita: C,
  instanteMs: number,
  citas: C[],
  profesionalId: string,
  politica: Solapamiento = 'siempre',
): number {
  if (politica === 'nunca') return instanteMs;
  const r = reposoEn(instanteMs, citas, profesionalId, cita.id);
  if (!r) return instanteMs;
  const activaMs = (cita.fin_activa ? ms(cita.fin_activa) : ms(cita.fin)) - ms(cita.inicio);
  let inicio = instanteMs;
  if (inicio + activaMs > r.finMs && r.finMs - activaMs >= r.iniMs) inicio = r.finMs - activaMs;
  return Math.max(inicio, r.iniMs);
}

export type DecisionSuelta =
  | { tipo: 'sin_cambio' }
  /** Cabe. `ajustada` si se ha pegado al final de la cita anterior. */
  | { tipo: 'ok'; payload: PayloadMover; col: Colocacion; ajustada: boolean; enReposo: boolean }
  /** Cabe en el hueco pero pisa un bloqueo o se pasa del cierre: se avisa y se deja. */
  | { tipo: 'aviso_franja'; motivo: string; horaTxt: string; payload: PayloadMover; col: Colocacion }
  /** Solo con `siempre`. Empieza en un reposo y se pasa: se deja asumir el riesgo. */
  | { tipo: 'aviso_reposo'; overflowMin: number; hostId: string; horaTxt: string; payload: PayloadMover; col: Colocacion }
  /** Solo con `siempre`. Cae encima de otra: se puede forzar, y si hay hueco cerca se ofrece. */
  | { tipo: 'aviso_solape'; conId: string; horaTxt: string; payload: PayloadMover; col: Colocacion; alternativa: Alternativa | null }
  /** No cabe, pero hay un hueco valido cerca. `overflowMin` si es por pasarse de un reposo. */
  | ({ tipo: 'alternativa'; overflowMin: number | null } & Alternativa)
  | { tipo: 'rechazo'; mensaje: string };

export interface Alternativa {
  horaTxt: string;
  payload: PayloadMover;
  col: Colocacion;
}

export interface EntradaSuelta<C extends CitaMovible> {
  cita: C;
  profesionalId: string;
  inicioMs: number;
  dia: Date;
  /** Todas las citas del dia, sin filtrar. */
  citas: C[];
  /** Franjas del profesional destino. */
  franjas: Franja[];
  aperturaMs: number;
  cierreMs: number;
  solapamiento?: Solapamiento;
}

export function decidirSuelta<C extends CitaMovible>(e: EntradaSuelta<C>): DecisionSuelta {
  const { cita, profesionalId, dia, aperturaMs, cierreMs } = e;
  const politica = e.solapamiento ?? 'siempre';
  if (e.inicioMs === ms(cita.inicio) && profesionalId === cita.profesional_id) {
    return { tipo: 'sin_cambio' };
  }

  const otras = ocupantes(e.citas, profesionalId, cita.id);
  let col = colocarEn(cita, e.inicioMs);
  let fases = fasesEn(cita, col.inicioMs);
  let cabe = cabeAhi(fases, otras, politica);
  let ajustada = false;

  // Choca, pero se ha soltado cerca del final de la cita anterior y justo despues
  // cabe entera: se pega ahi. Es lo que se queria y no merece un dialogo.
  if (!cabe) {
    const anterior = otras.find((c) => {
      const f = ms(c.fin);
      return f <= col.inicioMs + 25 * MINUTO_MS && f > col.inicioMs - 45 * MINUTO_MS;
    });
    if (anterior) {
      const pegada = colocarEn(cita, ms(anterior.fin));
      const fasesPegada = fasesEn(cita, pegada.inicioMs);
      if (cabeAhi(fasesPegada, otras, politica) && pegada.finMs <= cierreMs) {
        col = pegada;
        fases = fasesPegada;
        cabe = true;
        ajustada = true;
      }
    }
  }

  if (!cabe) {
    // Empieza dentro de un reposo y solo se pasa de el.
    const r = politica === 'nunca' ? null : reposoEn(col.inicioMs, e.citas, profesionalId, cita.id);
    const overflowMin = r ? Math.ceil((col.finActivaMs - r.finMs) / MINUTO_MS) : 0;
    const soloSePasa =
      !!r && overflowMin > 0 && cabeAhi(fases, otras.filter((c) => c.id !== r.host.id), politica);

    if (politica === 'siempre' && soloSePasa) {
      return {
        tipo: 'aviso_reposo',
        overflowMin,
        hostId: (r as { host: C }).host.id,
        horaTxt: horaDe(col.inicioMs),
        payload: payloadDe(cita, col, profesionalId),
        col,
      };
    }

    const iso = (v: number) => new Date(v).toISOString();
    const sinMarcas = politica === 'nunca';
    const alternativaIso = mejorAlternativaSlot(
      {
        id: cita.id,
        inicio: iso(col.inicioMs),
        fin: iso(col.finMs),
        fin_activa: cita.fin_activa && !sinMarcas ? iso(col.finActivaMs) : null,
        fin_espera: cita.fin_espera && !sinMarcas ? iso(col.finEsperaMs) : null,
      },
      col.inicioMs,
      (sinMarcas
        ? otras.map((c) => ({ ...c, fin_activa: null, fin_espera: null, cita_fases: null }))
        : otras) as unknown as CitaRetraso[],
      { aperturaMs, cierreMs },
    );
    let alternativa: Alternativa | null = null;
    if (alternativaIso) {
      const colAlt = colocarEn(cita, ms(alternativaIso));
      alternativa = { horaTxt: horaDe(colAlt.inicioMs), payload: payloadDe(cita, colAlt, profesionalId), col: colAlt };
    }

    if (politica === 'siempre') {
      return {
        tipo: 'aviso_solape',
        conId: (conQuienChoca(fases, otras) as C).id,
        horaTxt: horaDe(col.inicioMs),
        payload: payloadDe(cita, col, profesionalId),
        col,
        alternativa,
      };
    }
    if (alternativa) return { tipo: 'alternativa', overflowMin: soloSePasa ? overflowMin : null, ...alternativa };
    return {
      tipo: 'rechazo',
      mensaje: soloSePasa
        ? `Ahí no cabe: se pasa ${overflowMin} min del reposo.`
        : 'Ahí no cabe: esa hora choca con otra cita.',
    };
  }

  const payload = payloadDe(cita, col, profesionalId);
  const horaTxt = horaDe(col.inicioMs);

  if (col.finMs > cierreMs) {
    return {
      tipo: 'aviso_franja',
      motivo: `Terminaría a las ${horaDe(col.finMs)}, después del cierre (${horaDe(cierreMs)})`,
      horaTxt,
      payload,
      col,
    };
  }

  // Se avisa por cada tramo de TRABAJO: que el reposo caiga en un descanso no le
  // impide a nadie irse a comer.
  for (const [a, b] of ventanasActivas(fases)) {
    const franja = franjaEn(e.franjas, minutosEnDia(a, dia), minutosEnDia(b, dia));
    if (franja) {
      return {
        tipo: 'aviso_franja',
        motivo: franja.motivo || franja.etiqueta,
        horaTxt,
        payload,
        col,
      };
    }
  }

  return {
    tipo: 'ok',
    payload,
    col,
    ajustada,
    enReposo: politica !== 'nunca' && !!reposoEn(col.inicioMs, e.citas, profesionalId, cita.id),
  };
}

// ---------------------------------------------------------------------------
// Cadenas: mover un eslabon sin romper el orden
// ---------------------------------------------------------------------------

export interface EslabonCadena extends CitaMovible {
  orden_en_grupo?: number | null;
}

/**
 * True si un eslabon, en su sitio nuevo, se monta sobre el anterior o el siguiente
 * de la cadena. La clienta no puede estar en dos sillas: antes esto no se miraba
 * (el aviso que habia preguntaba por un campo que la consulta no trae).
 */
export function rompeOrdenDeCadena<C extends EslabonCadena>(
  cita: C,
  col: Colocacion,
  eslabones: C[],
): boolean {
  const orden = [...eslabones].sort(
    (a, b) => (a.orden_en_grupo ?? 0) - (b.orden_en_grupo ?? 0) || ms(a.inicio) - ms(b.inicio),
  );
  const i = orden.findIndex((c) => c.id === cita.id);
  if (i < 0) return false;
  const anterior = orden[i - 1];
  const siguiente = orden[i + 1];
  if (anterior && col.inicioMs < ms(anterior.fin)) return true;
  if (siguiente && col.finMs > ms(siguiente.inicio)) return true;
  return false;
}

/** Mueve la cadena entera el mismo desplazamiento. */
export function moverCadena<C extends EslabonCadena>(
  eslabones: C[],
  deltaMs: number,
): { cita: C; col: Colocacion; payload: PayloadMover }[] {
  return eslabones.map((c) => {
    const col = colocarEn(c, ms(c.inicio) + deltaMs);
    return { cita: c, col, payload: payloadDe(c, col, c.profesional_id) };
  });
}

/** Primer eslabon que chocaria si la cadena entera se mueve ese desplazamiento. */
export function choqueDeCadena<C extends EslabonCadena>(
  eslabones: C[],
  deltaMs: number,
  citas: C[],
  politica: Solapamiento = 'siempre',
): C | null {
  const ids = new Set(eslabones.map((c) => c.id));
  for (const c of eslabones) {
    const otras = ocupantes(citas, c.profesional_id, c.id).filter((o) => !ids.has(o.id));
    const f = fasesEn(c, ms(c.inicio) + deltaMs);
    if (!cabeAhi(f, otras, politica)) return conQuienChoca(f, otras);
  }
  return null;
}
