// La escala vertical de la rejilla: de minutos de reloj a pixeles y vuelta.
//
// Casi siempre es una recta. Con `compactEmpty` deja de serlo: las horas sin nada
// encogen y el dia cabe de un vistazo. Por eso tarjetas, lineas, arrastre y previas
// preguntan aqui y nadie multiplica por su cuenta: una posicion calculada a mano se
// descuadraria en cuanto hay un tramo comprimido.

import { minutosAHora, type RangoDia } from './tiempo.ts';

export interface TramoEscala {
  iniMin: number;
  finMin: number;
  topPx: number;
  pxHora: number;
  comprimido: boolean;
}

export interface EscalaDia {
  rango: RangoDia;
  /** Pixeles por hora de las horas normales. */
  pxHora: number;
  tramos: TramoEscala[];
  alto: number;
}

export function escalaLineal(rango: RangoDia, pxHora: number): EscalaDia {
  const alto = ((rango.finMin - rango.iniMin) / 60) * pxHora;
  return {
    rango,
    pxHora,
    alto,
    tramos: [{ iniMin: rango.iniMin, finMin: rango.finMin, topPx: 0, pxHora, comprimido: false }],
  };
}

/** Altura de una hora comprimida: lo justo para leer su etiqueta. */
export function pxHoraComprimida(pxHora: number): number {
  return Math.max(18, Math.round(pxHora / 4));
}

export interface EntradaEscala {
  rango: RangoDia;
  pxHora: number;
  compactar: boolean;
  /** Tramos en minutos con algo dentro, de cualquier columna. */
  ocupados: [number, number][];
  /** Minuto actual, si el dia es hoy: la hora en curso nunca se comprime. */
  ahoraMin?: number | null;
}

export function escalaDelDia(e: EntradaEscala): EscalaDia {
  const { rango, pxHora } = e;
  if (!e.compactar) return escalaLineal(rango, pxHora);

  const horas: { ini: number; vacia: boolean }[] = [];
  for (let ini = rango.iniMin; ini < rango.finMin; ini += 60) {
    const fin = ini + 60;
    const conAlgo = e.ocupados.some(([a, b]) => a < fin && b > ini);
    const esAhora = e.ahoraMin != null && e.ahoraMin >= ini && e.ahoraMin < fin;
    horas.push({ ini, vacia: !conAlgo && !esAhora });
  }

  const tramos: TramoEscala[] = [];
  let topPx = 0;
  let i = 0;
  while (i < horas.length) {
    let j = i;
    while (j + 1 < horas.length && horas[j + 1].vacia === horas[i].vacia) j++;
    const cuantas = j - i + 1;
    // Una hora suelta entre dos citas no se toca: encogerla descoloca mas que ayuda.
    const comprimido = horas[i].vacia && cuantas >= 2;
    const px = comprimido ? pxHoraComprimida(pxHora) : pxHora;
    tramos.push({ iniMin: horas[i].ini, finMin: horas[j].ini + 60, topPx, pxHora: px, comprimido });
    topPx += cuantas * px;
    i = j + 1;
  }
  return { rango, pxHora, tramos, alto: topPx };
}

export function pxDeMinuto(e: EscalaDia, min: number): number {
  if (min <= e.rango.iniMin) return 0;
  if (min >= e.rango.finMin) return e.alto;
  const t = e.tramos.find((x) => min >= x.iniMin && min < x.finMin) ?? e.tramos[e.tramos.length - 1];
  return t.topPx + ((min - t.iniMin) / 60) * t.pxHora;
}

export function minutoDePx(e: EscalaDia, px: number): number {
  if (px <= 0) return e.rango.iniMin;
  if (px >= e.alto) return e.rango.finMin;
  for (let i = e.tramos.length - 1; i >= 0; i--) {
    const t = e.tramos[i];
    if (px >= t.topPx) return t.iniMin + ((px - t.topPx) / t.pxHora) * 60;
  }
  return e.rango.iniMin;
}

export interface LineaEscala {
  min: number;
  topPx: number;
  hora: boolean;
  etiqueta: string | null;
}

/** Lineas de la rejilla: una por hora y otra fina en las medias, salvo si esta comprimida. */
export function lineasDeEscala(e: EscalaDia): LineaEscala[] {
  const lineas: LineaEscala[] = [];
  for (const t of e.tramos) {
    for (let min = t.iniMin; min < t.finMin; min += 60) {
      lineas.push({ min, topPx: pxDeMinuto(e, min), hora: true, etiqueta: minutosAHora(min) });
      if (!t.comprimido) {
        lineas.push({ min: min + 30, topPx: pxDeMinuto(e, min + 30), hora: false, etiqueta: null });
      }
    }
  }
  return lineas;
}
