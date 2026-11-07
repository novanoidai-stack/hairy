import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { trazarCadena } from './trazoCadena.ts';

const rect = (columna: number, x: number, y: number, ancho = 100, alto = 50) => ({ columna, x, y, ancho, alto });

Deno.test('un solo eslabon en pantalla: no hay linea', () => {
  assertEquals(trazarCadena([rect(0, 0, 0)]), []);
});

Deno.test('misma columna: recta del pie a la cabeza', () => {
  const [t] = trazarCadena([rect(1, 200, 0), rect(1, 200, 80)]);
  assertEquals(t.desde.x, t.hasta.x);
  assertEquals(t.desde.y, 50);
  assertEquals(t.hasta.y, 80);
});

Deno.test('hacia la derecha: sale del lateral derecho y entra por el izquierdo', () => {
  const [t] = trazarCadena([rect(0, 0, 0), rect(2, 400, 60)]);
  assertEquals(t.desde.x, 100);
  assertEquals(t.hasta.x, 400);
  assert(t.d.startsWith('M 100'));
});

Deno.test('hacia la izquierda: al reves', () => {
  const [t] = trazarCadena([rect(2, 400, 0), rect(0, 0, 60)]);
  assertEquals(t.desde.x, 400);
  assertEquals(t.hasta.x, 100);
});

Deno.test('tres eslabones: dos tramos, en orden', () => {
  assertEquals(trazarCadena([rect(0, 0, 0), rect(1, 200, 60), rect(2, 400, 120)]).length, 2);
});
