// La linea que une los eslabones de una cadena.
//
// Una cadena es una RELACION entre citas, no un estado: no tiñe el bloque. Solo se une
// lo que esta en pantalla: si un eslabon cae en una columna que no se ve, la linea
// enlaza los que quedan.

export interface RectEslabon {
  /** Columna en la que esta. */
  columna: number;
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

export interface TramoCadena {
  d: string;
  desde: { x: number; y: number };
  hasta: { x: number; y: number };
  /** Solo el arranque: la otra punta esta en una columna que no se ve. Un punto, no dos. */
  cola?: boolean;
}

/** Lo que se aparta el enganche de la esquina: el nombre vive en la esquina contraria. */
const ESQUINA_PX = 30;
/** Con menos largo que esto, una costura vertical no se lee. */
const COSTURA_MIN_PX = 14;
/** Lo que asoma la cola por fuera de la tarjeta, hacia la columna de al lado. */
const COLA_PX = 10;

// Se engancha por el borde de las tarjetas, nunca por dentro: dentro esta el texto. Va por
// encima de ellas y con largo de sobra, porque lo normal es que el segundo eslabon empiece
// justo al acabar el primero: entre dos columnas vecinas solo hay seis pixeles y, sin
// esto, la linea se quedaba en un rizo que parecia un defecto.
export function trazarCadena(rects: RectEslabon[]): TramoCadena[] {
  const tramos: TramoCadena[] = [];
  for (let i = 0; i < rects.length - 1; i++) {
    const a = rects[i];
    const b = rects[i + 1];
    let y1 = a.y + a.alto;
    let y2 = b.y;

    if (a.columna === b.columna) {
      // Misma columna: una costura recta por el centro.
      const x = Math.min(a.x + a.ancho / 2, b.x + b.ancho / 2);
      const falta = COSTURA_MIN_PX - (y2 - y1);
      if (falta > 0) {
        y1 -= falta / 2;
        y2 += falta / 2;
      }
      tramos.push({ d: `M ${x} ${y1} L ${x} ${y2}`, desde: { x, y: y1 }, hasta: { x, y: y2 } });
      continue;
    }

    // Salto de columna: de la esquina que mira hacia la otra tarjeta a la que la recibe,
    // bajando por la calle entre columnas, que es donde no hay nada que tapar.
    const haciaDerecha = b.columna > a.columna;
    const dentroA = Math.min(ESQUINA_PX, a.ancho / 2);
    const dentroB = Math.min(ESQUINA_PX, b.ancho / 2);
    const x1 = haciaDerecha ? a.x + a.ancho - dentroA : a.x + dentroA;
    const x2 = haciaDerecha ? b.x + dentroB : b.x + b.ancho - dentroB;
    const curva = Math.abs(x2 - x1) / 2;
    const dir = haciaDerecha ? 1 : -1;
    tramos.push({
      d: `M ${x1} ${y1} C ${x1 + dir * curva} ${y1}, ${x2 - dir * curva} ${y2}, ${x2} ${y2}`,
      desde: { x: x1, y: y1 },
      hasta: { x: x2, y: y2 },
    });
  }
  return tramos;
}

/**
 * En el movil se ve una columna por pantalla: el salto de columna no se puede ver entero y,
 * trazado igual, cruzaba por encima de las citas de en medio como si las tachara. Ahi cada
 * tarjeta lleva solo su cola, saliendo por el lado de la columna con la que sigue.
 */
export function trazarCadenaEnUnaColumna(rects: RectEslabon[]): TramoCadena[] {
  const tramos: TramoCadena[] = [];
  for (let i = 0; i < rects.length - 1; i++) {
    const a = rects[i];
    const b = rects[i + 1];
    if (a.columna === b.columna) {
      tramos.push(...trazarCadena([a, b]));
      continue;
    }
    const haciaDerecha = b.columna > a.columna;
    const ya = a.y + a.alto;
    const xa = haciaDerecha ? a.x + a.ancho - Math.min(ESQUINA_PX, a.ancho / 2) : a.x + Math.min(ESQUINA_PX, a.ancho / 2);
    const bordeA = haciaDerecha ? a.x + a.ancho + COLA_PX : a.x - COLA_PX;
    tramos.push({ d: `M ${xa} ${ya} L ${bordeA} ${ya}`, desde: { x: xa, y: ya }, hasta: { x: bordeA, y: ya }, cola: true });
    const yb = b.y;
    const xb = haciaDerecha ? b.x + Math.min(ESQUINA_PX, b.ancho / 2) : b.x + b.ancho - Math.min(ESQUINA_PX, b.ancho / 2);
    const bordeB = haciaDerecha ? b.x - COLA_PX : b.x + b.ancho + COLA_PX;
    tramos.push({ d: `M ${xb} ${yb} L ${bordeB} ${yb}`, desde: { x: xb, y: yb }, hasta: { x: bordeB, y: yb }, cola: true });
  }
  return tramos;
}
