import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { trazarCadena, trazarCadenaEnUnaColumna } from './trazoCadena.ts';

const rect = (columna: number, x: number, y: number, ancho = 100, alto = 50) => ({ columna, x, y, ancho, alto });

Deno.test('un solo eslabon en pantalla: no hay linea', () => {
  assertEquals(trazarCadena([rect(0, 0, 0)]), []);
});

Deno.test('misma columna: costura recta del pie a la cabeza, por el centro', () => {
  const [t] = trazarCadena([rect(1, 200, 0), rect(1, 200, 80)]);
  assertEquals(t.desde, { x: 250, y: 50 });
  assertEquals(t.hasta, { x: 250, y: 80 });
});

Deno.test('misma columna y pegadas: la costura sigue teniendo largo', () => {
  const [t] = trazarCadena([rect(1, 200, 0), rect(1, 200, 50)]);
  assertEquals(t.hasta.y - t.desde.y, 14);
  assertEquals(t.desde.y, 43);
});

Deno.test('hacia la derecha: del borde de la primera al de la segunda', () => {
  const [t] = trazarCadena([rect(0, 0, 0), rect(2, 400, 60)]);
  assertEquals(t.desde, { x: 70, y: 50 });
  assertEquals(t.hasta, { x: 430, y: 60 });
  assert(t.d.startsWith('M 70'));
});

Deno.test('hacia la izquierda: al reves', () => {
  const [t] = trazarCadena([rect(2, 400, 0), rect(0, 0, 60)]);
  assertEquals(t.desde.x, 430);
  assertEquals(t.hasta.x, 70);
});

Deno.test('una empieza justo cuando acaba la otra: la linea se sigue viendo', () => {
  // Columnas vecinas con seis pixeles entre medias: el caso que parecia un defecto.
  const [t] = trazarCadena([rect(0, 0, 0, 100, 60), rect(1, 106, 60, 100, 60)]);
  assert(t.hasta.x - t.desde.x >= 60, 'tiene largo de sobra para leerse');
});

Deno.test('la linea no entra en la tarjeta: alli esta el nombre', () => {
  const [t] = trazarCadena([rect(0, 0, 0, 100, 60), rect(1, 106, 60, 100, 60)]);
  assertEquals(t.desde.y, 60);
  assertEquals(t.hasta.y, 60);
});

Deno.test('tarjetas estrechas: el enganche no se sale de ellas', () => {
  const [t] = trazarCadena([rect(0, 0, 0, 20, 14), rect(1, 26, 14, 20, 14)]);
  assertEquals(t.desde.x, 10);
  assertEquals(t.hasta.x, 36);
});

Deno.test('tres eslabones: dos tramos, en orden', () => {
  assertEquals(trazarCadena([rect(0, 0, 0), rect(1, 200, 60), rect(2, 400, 120)]).length, 2);
});

Deno.test('una columna por pantalla: el salto de columna son dos colas que no cruzan nada', () => {
  // Maria (0) -> Laura (2): la linea de antes cruzaba la columna de Carlos entera.
  const tramos = trazarCadenaEnUnaColumna([rect(0, 0, 0, 300, 50), rect(2, 620, 50, 300, 50)]);
  assertEquals(tramos.length, 2);
  assert(tramos.every((t) => t.cola));
  // La de la primera sale por su derecha y no pasa de su columna.
  assertEquals(tramos[0].desde, { x: 270, y: 50 });
  assertEquals(tramos[0].hasta, { x: 310, y: 50 });
  // La de la segunda entra por su izquierda.
  assertEquals(tramos[1].desde, { x: 650, y: 50 });
  assertEquals(tramos[1].hasta, { x: 610, y: 50 });
});

Deno.test('una columna por pantalla: dentro de la misma columna, la costura de siempre', () => {
  const rects = [rect(1, 200, 0), rect(1, 200, 80)];
  assertEquals(trazarCadenaEnUnaColumna(rects), trazarCadena(rects));
});

Deno.test('una columna por pantalla: hacia la izquierda, las colas salen por la izquierda', () => {
  const [a, b] = trazarCadenaEnUnaColumna([rect(2, 620, 0, 300, 50), rect(0, 0, 50, 300, 50)]);
  assert(a.hasta.x < a.desde.x);
  assert(b.hasta.x > b.desde.x);
});
