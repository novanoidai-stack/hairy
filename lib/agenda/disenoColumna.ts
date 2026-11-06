// Geometria de una columna de la rejilla: donde va cada tarjeta y cada tramo.
//
// Es la UNICA fuente de posiciones. Las tarjetas, la linea de las cadenas y la
// previa de arrastre salen de aqui: cuando cada uno calculaba por su cuenta, un
// caso que la formula no contemplaba ponia la linea donde no habia tarjeta.
//
// Una posicion horizontal es `fraccion del ancho de columna + pixeles`, porque el
// ancho real no se conoce aqui y CSS lo resuelve con calc(). Todo es lineal, asi
// que una cita dentro de un reposo se coloca sumando y escalando sin medir nada.

import { minutosEnDia, MINUTO_MS, type RangoDia } from './tiempo.ts';
import { repartirCarriles, type CitaCarril, type PosicionCarril } from './carriles.ts';
import { tramosDeCita, type TramoCita } from './reposos.ts';

/** Separacion de la tarjeta con el borde de la columna. */
export const MARGEN_COLUMNA_PX = 3;
/** Separacion entre carriles. */
export const HUECO_CARRIL_PX = 3;
/** Lo que se aparta una cita anidada del borde de su reposo. */
export const SANGRIA_REPOSO_IZQ_PX = 12;
export const SANGRIA_REPOSO_DER_PX = 6;
/** Ancho de una cita muerta que comparte hora con una viva. */
export const ANCHO_MUERTA_PX = 20;

export interface MedidaX {
  frac: number;
  px: number;
}

export interface TramoDibujo extends TramoCita {
  topPx: number;
  altoPx: number;
}

export interface BloqueCita<C> {
  cita: C;
  id: string;
  topPx: number;
  altoPx: number;
  izq: MedidaX;
  ancho: MedidaX;
  tramos: TramoDibujo[];
  /** Alto disponible para el texto: el primer tramo de trabajo. */
  altoTextoPx: number;
  hayReposo: boolean;
  anidada: boolean;
  hostId: string | null;
  desbordaMin: number;
  muerta: boolean;
  /** Cita muerta que comparte hora con una viva: se pinta como un filo. */
  arrinconada: boolean;
  duracionMin: number;
}

export interface GeometriaColumna {
  dia: Date;
  rango: RangoDia;
  pxHora: number;
  /** Alto minimo de una tarjeta, para que siempre se pueda pulsar. */
  altoMinPx?: number;
}

export const ALTO_MIN_PX = 14;

export function pxDeMinutos(min: number, pxHora: number): number {
  return (min / 60) * pxHora;
}

export function topDeMinuto(min: number, rango: RangoDia, pxHora: number): number {
  return pxDeMinutos(min - rango.iniMin, pxHora);
}

/** Minuto de reloj de una altura de la rejilla. */
export function minutoDeTop(topPx: number, rango: RangoDia, pxHora: number): number {
  return rango.iniMin + (topPx / pxHora) * 60;
}

/** Alto total de la rejilla en pixeles. */
export function altoRejilla(rango: RangoDia, pxHora: number): number {
  return pxDeMinutos(rango.finMin - rango.iniMin, pxHora);
}

function rectDeCarril(p: PosicionCarril): { izq: MedidaX; ancho: MedidaX } {
  const frac = 1 / p.carriles;
  const ultimo = p.carril === p.carriles - 1;
  return {
    izq: { frac: p.carril * frac, px: p.carril === 0 ? MARGEN_COLUMNA_PX : HUECO_CARRIL_PX / 2 },
    ancho: {
      frac,
      px:
        -(p.carril === 0 ? MARGEN_COLUMNA_PX : HUECO_CARRIL_PX / 2) -
        (ultimo ? MARGEN_COLUMNA_PX : HUECO_CARRIL_PX / 2),
    },
  };
}

export function disenarColumna<C extends CitaCarril>(
  citas: C[],
  geo: GeometriaColumna,
): BloqueCita<C>[] {
  const { dia, rango, pxHora } = geo;
  const altoMin = geo.altoMinPx ?? ALTO_MIN_PX;
  const posiciones = repartirCarriles(citas, {
    minVisualMs: (altoMin / pxHora) * 60 * MINUTO_MS,
  });
  const porId = new Map(citas.map((c) => [c.id, c]));

  const rects = new Map<string, { izq: MedidaX; ancho: MedidaX }>();
  const rectDe = (id: string, pila: Set<string> = new Set()): { izq: MedidaX; ancho: MedidaX } => {
    const hecho = rects.get(id);
    if (hecho) return hecho;
    const p = posiciones.get(id) as PosicionCarril;
    let rect = rectDeCarril(p);
    // `pila` corta un ciclo imposible en datos sanos: dos citas que se alojan la
    // una a la otra en sus reposos. Sin esto la rejilla se quedaria colgada.
    if (p.anidada && p.hostId && porId.has(p.hostId) && !pila.has(p.hostId)) {
      pila.add(id);
      const host = rectDe(p.hostId, pila);
      const dentroIzq: MedidaX = { frac: host.izq.frac, px: host.izq.px + SANGRIA_REPOSO_IZQ_PX };
      const dentroAncho: MedidaX = {
        frac: host.ancho.frac,
        px: host.ancho.px - SANGRIA_REPOSO_IZQ_PX - SANGRIA_REPOSO_DER_PX,
      };
      const parte = 1 / p.subCarriles;
      rect = {
        izq: {
          frac: dentroIzq.frac + dentroAncho.frac * parte * p.subCarril,
          px: dentroIzq.px + dentroAncho.px * parte * p.subCarril + (p.subCarril > 0 ? HUECO_CARRIL_PX / 2 : 0),
        },
        ancho: {
          frac: dentroAncho.frac * parte,
          px: dentroAncho.px * parte - (p.subCarriles > 1 ? HUECO_CARRIL_PX / 2 : 0),
        },
      };
    }
    rects.set(id, rect);
    return rect;
  };

  const vivas = citas.filter((c) => !(posiciones.get(c.id) as PosicionCarril).muerta);

  return citas.map((c) => {
    const p = posiciones.get(c.id) as PosicionCarril;
    const iniMin = minutosEnDia(c.inicio, dia);
    const finMin = Math.max(iniMin, minutosEnDia(c.fin, dia));
    const topPx = topDeMinuto(iniMin, rango, pxHora);
    const altoReal = pxDeMinutos(finMin - iniMin, pxHora);
    const altoPx = Math.max(altoMin, altoReal);

    const tramos: TramoDibujo[] = tramosDeCita(c).map((t) => {
      const a = minutosEnDia(t.iniMs, dia);
      const b = minutosEnDia(t.finMs, dia);
      return { ...t, topPx: pxDeMinutos(a - iniMin, pxHora), altoPx: pxDeMinutos(b - a, pxHora) };
    });
    // Un reposo de un par de pixeles no se puede pintar ni pulsar: se ignora.
    const hayReposo = !p.muerta && tramos.some((t) => t.tipo === 'reposo' && t.altoPx > 2);
    const primero = tramos[0];
    const altoTextoPx =
      hayReposo && primero?.tipo !== 'reposo' ? Math.max(altoMin, primero?.altoPx ?? altoPx) : altoPx;

    let rect = rectDe(c.id);
    let arrinconada = false;
    if (p.muerta) {
      const finMs = new Date(c.fin).getTime();
      const iniMs = new Date(c.inicio).getTime();
      arrinconada = vivas.some(
        (v) => new Date(v.inicio).getTime() < finMs && new Date(v.fin).getTime() > iniMs,
      );
      if (arrinconada) {
        rect = {
          izq: { frac: 1, px: -ANCHO_MUERTA_PX - MARGEN_COLUMNA_PX },
          ancho: { frac: 0, px: ANCHO_MUERTA_PX },
        };
      }
    }

    return {
      cita: c,
      id: c.id,
      topPx,
      altoPx,
      izq: rect.izq,
      ancho: rect.ancho,
      tramos,
      altoTextoPx,
      hayReposo,
      anidada: p.anidada,
      hostId: p.hostId,
      desbordaMin: p.desbordaMin,
      muerta: p.muerta,
      arrinconada,
      duracionMin: Math.round((new Date(c.fin).getTime() - new Date(c.inicio).getTime()) / MINUTO_MS),
    };
  });
}

/** Valor listo para CSS. */
export function cssMedida(m: MedidaX): string {
  return `calc(${(m.frac * 100).toFixed(4)}% + ${m.px.toFixed(2)}px)`;
}

/** La misma medida en pixeles, cuando ya se conoce el ancho de columna. */
export function pxMedida(m: MedidaX, anchoColumna: number): number {
  return m.frac * anchoColumna + m.px;
}
