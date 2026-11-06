// La linea que une los eslabones de una cadena.
//
// Una cadena es una RELACION entre citas, no un estado: no tiñe el bloque y va por
// debajo de las tarjetas. Solo se une lo que esta en pantalla: si un eslabon cae en
// una columna que no se ve, la linea enlaza los que quedan.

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
}

/** Lo que se aparta el enganche de la esquina de la tarjeta. */
const ENTRADA_PX = 8;

export function trazarCadena(rects: RectEslabon[]): TramoCadena[] {
  const tramos: TramoCadena[] = [];
  for (let i = 0; i < rects.length - 1; i++) {
    const a = rects[i];
    const b = rects[i + 1];
    const yA = a.y + a.alto;
    const yB = b.y;

    if (a.columna === b.columna) {
      // Misma columna: una linea recta del pie de una a la cabeza de la otra.
      const x = a.x + ENTRADA_PX * 2;
      tramos.push({
        d: `M ${x} ${yA} L ${x} ${yB}`,
        desde: { x, y: yA },
        hasta: { x, y: yB },
      });
      continue;
    }

    // Salto de columna: sale del lateral que mira hacia la otra tarjeta, a la altura
    // de su pie, y entra por el lateral opuesto a la altura de su cabeza.
    const haciaDerecha = b.columna > a.columna;
    const x1 = haciaDerecha ? a.x + a.ancho : a.x;
    const x2 = haciaDerecha ? b.x : b.x + b.ancho;
    const y1 = yA - Math.min(ENTRADA_PX, a.alto / 2);
    const y2 = yB + Math.min(ENTRADA_PX, b.alto / 2);
    // Entre columnas vecinas hay unos pixeles: una curva con mas radio haria un rizo.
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
