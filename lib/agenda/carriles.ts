// Reparto de carriles de una columna: quien va al lado de quien y quien va DENTRO
// de quien.
//
// Sale tal cual del useMemo que vivia en Timeline.web.tsx. La regla no se ha
// tocado; lo que cambia, y esta escrito abajo, es que ahora mira todos los
// reposos de la cita y no solo el primero, y que admite una duracion visual
// minima (una cita de 5 minutos mide lo que mide en pantalla aunque dure 5).

import { sinCarrilPropio } from '../constants.ts';
import { MINUTO_MS } from './tiempo.ts';
import { repososDeCita, type CitaConFases } from './reposos.ts';

export interface CitaCarril extends CitaConFases {
  id: string;
  estado?: string | null;
}

export interface PosicionCarril {
  carril: number;
  carriles: number;
  anidada: boolean;
  hostId: string | null;
  /** Minutos que la cita se sale del reposo que la aloja. */
  desbordaMin: number;
  subCarril: number;
  subCarriles: number;
  /** Cancelada o no-show: su hueco esta libre de verdad y no compite por sitio. */
  muerta: boolean;
}

export interface OpcionesCarriles {
  /**
   * Duracion por debajo de la cual una cita ocupa igualmente este tiempo en
   * pantalla. Sin esto, una cita de 5 minutos seguida de otra se montan: en la
   * rejilla mide lo mismo que una de 15 aunque no se solape con nadie.
   */
  minVisualMs?: number;
}

const ms = (iso: string) => new Date(iso).getTime();

export function repartirCarriles<C extends CitaCarril>(
  citas: C[],
  opts: OpcionesCarriles = {},
): Map<string, PosicionCarril> {
  const minVisual = opts.minVisualMs ?? 0;
  const finVisual = (c: C) => Math.max(ms(c.fin), ms(c.inicio) + minVisual);
  const res = new Map<string, PosicionCarril>();

  for (const c of citas) {
    res.set(c.id, {
      carril: 0,
      carriles: 1,
      anidada: false,
      hostId: null,
      desbordaMin: 0,
      subCarril: 0,
      subCarriles: 1,
      muerta: sinCarrilPropio(c.estado),
    });
  }

  // Citas ANIDADAS: aprovechan el reposo de otra del mismo profesional. No parten
  // la columna, se pintan dentro. Cuenta como anidada cuando SOLAPA con el reposo,
  // no solo cuando empieza dentro: bastaba arrastrarla un minuto por delante de
  // fin_activa para que chocara con su host y se fuera a la derecha. Se elige el
  // reposo con el que mas se solapa, por si hay varios.
  const reposos = new Map(citas.map((c) => [c.id, repososDeCita(c)]));
  for (const c of citas) {
    const pos = res.get(c.id) as PosicionCarril;
    if (pos.muerta) continue;
    const cIni = ms(c.inicio);
    const cFin = ms(c.fin);
    let mejorHost: C | null = null;
    let mejorSolape = 0;
    let mejorDesborda = 0;
    for (const h of citas) {
      if (h.id === c.id) continue;
      // Una cita cancelada o con no-show no tiene reposo que aprovechar: su
      // clienta no esta, asi que no puede alojar a nadie dentro.
      if (sinCarrilPropio(h.estado)) continue;
      for (const r of reposos.get(h.id) ?? []) {
        const solape = Math.min(cFin, r.finMs) - Math.max(cIni, r.iniMs);
        if (solape <= 0) continue;
        // El grueso de la cita cae dentro del reposo, o empieza dentro de el.
        if (solape * 2 < cFin - cIni && (cIni < r.iniMs || cIni >= r.finMs)) continue;
        if (solape > mejorSolape) {
          mejorSolape = solape;
          mejorHost = h;
          mejorDesborda =
            Math.max(0, Math.round((cFin - r.finMs) / MINUTO_MS)) +
            Math.max(0, Math.round((r.iniMs - cIni) / MINUTO_MS));
        }
      }
    }
    if (mejorHost) {
      pos.anidada = true;
      pos.hostId = mejorHost.id;
      pos.desbordaMin = mejorDesborda;
    }
  }

  // Carriles SOLO entre las normales. Las canceladas y los no-shows quedan fuera:
  // si entraran, una cancelada partiria la columna y las vivas saldrian estrechas
  // y "al lado" de un hueco que ya no existe.
  const normales = citas
    .filter((c) => {
      const p = res.get(c.id) as PosicionCarril;
      return !p.anidada && !p.muerta;
    })
    .sort((a, b) => ms(a.inicio) - ms(b.inicio) || ms(b.fin) - ms(a.fin));

  let columnas: C[][] = [];
  let finGrupo: number | null = null;
  let grupo: C[] = [];
  const cerrarGrupo = () => {
    for (const c of grupo) (res.get(c.id) as PosicionCarril).carriles = columnas.length;
    columnas = [];
    finGrupo = null;
    grupo = [];
  };

  for (const c of normales) {
    const ini = ms(c.inicio);
    if (finGrupo !== null && ini >= finGrupo) cerrarGrupo();

    let colocada = false;
    for (let i = 0; i < columnas.length; i++) {
      const ultima = columnas[i][columnas[i].length - 1];
      if (finVisual(ultima) <= ini) {
        columnas[i].push(c);
        (res.get(c.id) as PosicionCarril).carril = i;
        colocada = true;
        break;
      }
    }
    if (!colocada) {
      (res.get(c.id) as PosicionCarril).carril = columnas.length;
      columnas.push([c]);
    }
    grupo.push(c);
    const fin = finVisual(c);
    if (finGrupo === null || fin > finGrupo) finGrupo = fin;
  }
  if (grupo.length > 0) cerrarGrupo();

  // Anidadas: sub-carriles por host, para que dos citas en el mismo reposo se
  // repartan lado a lado dentro del hueco en vez de montarse.
  const porHost = new Map<string, C[]>();
  for (const c of citas) {
    const p = res.get(c.id) as PosicionCarril;
    if (!p.anidada || !p.hostId) continue;
    const lista = porHost.get(p.hostId) ?? [];
    lista.push(c);
    porHost.set(p.hostId, lista);
  }
  for (const lista of porHost.values()) {
    lista.sort((a, b) => ms(a.inicio) - ms(b.inicio));
    const carriles: C[][] = [];
    for (const c of lista) {
      const hueco = carriles.findIndex((l) => finVisual(l[l.length - 1]) <= ms(c.inicio));
      if (hueco >= 0) {
        carriles[hueco].push(c);
        (res.get(c.id) as PosicionCarril).subCarril = hueco;
      } else {
        carriles.push([c]);
        (res.get(c.id) as PosicionCarril).subCarril = carriles.length - 1;
      }
    }
    for (const c of lista) (res.get(c.id) as PosicionCarril).subCarriles = carriles.length;
  }

  return res;
}
