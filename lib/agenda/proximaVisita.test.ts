import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { fechaDentroDe, proponerProxima, ritmoEnSemanas } from './proximaVisita.ts';

const cada = (dias: number, n: number, desde = '2026-01-05T10:00:00') => {
  const t0 = new Date(desde).getTime();
  return Array.from({ length: n }, (_, i) => new Date(t0 + i * dias * 86_400_000).toISOString());
};

Deno.test('proxima: con tres visitas regulares sale su ritmo', () => {
  assertEquals(ritmoEnSemanas(cada(21, 3)), 3);
  assertEquals(ritmoEnSemanas(cada(42, 5)), 6);
});

Deno.test('proxima: dos visitas no son un ritmo', () => {
  assertEquals(ritmoEnSemanas(cada(21, 2)), null);
  assertEquals(ritmoEnSemanas([]), null);
  assertEquals(proponerProxima(cada(21, 2)), { ritmo: null, opciones: [2, 4, 6] });
});

Deno.test('proxima: el mismo dia cuenta una vez, y un retoque o una ausencia larga no son ritmo', () => {
  const v = [...cada(28, 4), '2026-01-05T17:00:00', '2026-02-04T10:00:00', '2027-01-10T10:00:00'];
  assertEquals(ritmoEnSemanas(v), 4);
});

Deno.test('proxima: la mediana aguanta una visita suelta', () => {
  const v = ['2026-01-05T10:00:00', '2026-01-26T10:00:00', '2026-02-16T10:00:00', '2026-04-27T10:00:00', '2026-05-18T10:00:00'];
  assertEquals(ritmoEnSemanas(v), 3);
});

Deno.test('proxima: opciones alrededor del ritmo', () => {
  assertEquals(proponerProxima(cada(21, 4)).opciones, [2, 3, 4]);
  assertEquals(proponerProxima(cada(7, 4)).opciones, [1, 2]);
  assertEquals(proponerProxima(cada(56, 4)), { ritmo: 8, opciones: [6, 8, 10] });
});

Deno.test('proxima: misma hora de reloj aunque cambie la hora oficial', () => {
  const d = fechaDentroDe('2026-03-10T17:30:00', 3);
  assertEquals([d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()], [2, 31, 17, 30]);
});
