// Ejecutar: deno test --no-check --sloppy-imports lib/portal/textos/cuando.test.ts
import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { cuando, cuandoEs, enLista, laHora, rangoDias } from './cuando.ts';

const MADRID = 'Europe/Madrid';

Deno.test('cuando: la una es en singular, y las trece no', () => {
  assertEquals(['1:00', '01:30', '13:00', '10:00', '21:00', '0:00'].map((h) => laHora(h)), ['la 1:00', 'la 01:30', 'las 13:00', 'las 10:00', 'las 21:00', 'las 0:00']);
  assertEquals(laHora('1:00', 'en'), '1:00');
});

Deno.test('cuando: hoy, mañana, esta semana y mas alla', () => {
  const hoy = '2026-12-22';
  assertEquals(cuando('2026-12-22', '15:00', hoy), 'hoy a las 15:00');
  assertEquals(cuando('2026-12-23', '10:00', hoy), 'mañana a las 10:00');
  assertEquals(cuando('2026-12-24', '10:00', hoy), 'el jueves a las 10:00');
  assertEquals(cuando('2026-12-28', '10:00', hoy), 'el lunes a las 10:00');
  // El martes que viene ya no es «el martes».
  assertEquals(cuando('2026-12-29', '10:00', hoy), 'el martes 29 de diciembre a las 10:00');
  assertEquals(cuando('2027-01-07', '1:00', hoy), 'el jueves 7 de enero a la 1:00');
});

Deno.test('cuando: en ingles', () => {
  const hoy = '2026-12-22';
  assertEquals(cuando('2026-12-22', '15:00', hoy, 'en'), 'today at 15:00');
  assertEquals(cuando('2026-12-23', '10:00', hoy, 'en'), 'tomorrow at 10:00');
  assertEquals(cuando('2026-12-24', '10:00', hoy, 'en'), 'Thursday at 10:00');
  assertEquals(cuando('2027-01-07', '10:00', hoy, 'en'), 'Thursday 7 January at 10:00');
});

Deno.test('cuando: el dia es el del local, no el de UTC ni el del movil', () => {
  // 23:30 UTC del 22 ya es dia 23 en Madrid: lo del 23 es hoy, y no manana.
  assertEquals(cuandoEs('2026-12-23T08:30:00Z', new Date('2026-12-22T23:30:00Z'), MADRID), 'hoy a las 9:30');
  assertEquals(cuandoEs('2026-12-23T08:30:00Z', new Date('2026-12-22T22:30:00Z'), MADRID), 'mañana a las 9:30');
  assertEquals(cuandoEs('2026-12-24T20:00:00Z', new Date('2026-12-22T14:00:00Z'), MADRID), 'el jueves a las 21:00');
  assertEquals(cuandoEs('2026-12-24T20:00:00Z', new Date('2026-12-22T14:00:00Z'), 'Atlantic/Canary'), 'el jueves a las 20:00');
  // Con el cambio de hora de por medio, «mañana» sigue siendo mañana y las 21:00 siguen siendo las 21:00.
  assertEquals(cuandoEs('2027-03-28T19:00:00Z', new Date('2027-03-27T20:00:00Z'), MADRID), 'mañana a las 21:00');
  assertEquals(cuandoEs('2027-10-31T20:00:00Z', new Date('2027-10-30T19:00:00Z'), MADRID), 'mañana a las 21:00');
});

Deno.test('cuando: dias sueltos y dias seguidos', () => {
  assertEquals(rangoDias(['2026-12-25', '2026-12-25']), 'el 25 de diciembre');
  assertEquals(rangoDias(['2027-08-01', '2027-08-15']), 'del 1 al 15 de agosto');
  assertEquals(rangoDias(['2026-12-28', '2027-01-02']), 'del 28 de diciembre al 2 de enero');
  assertEquals(rangoDias(['2027-08-01', '2027-08-15'], 'en'), '1–15 August');
  assertEquals(rangoDias(['2026-12-28', '2027-01-02'], 'en'), '28 December – 2 January');
  assertEquals(rangoDias(['2026-12-25', '2026-12-25'], 'en'), '25 December');
});

Deno.test('cuando: una lista se lee como una frase', () => {
  assertEquals([[], ['a'], ['a', 'b'], ['a', 'b', 'c']].map((l) => enLista(l)), ['', 'a', 'a y b', 'a, b y c']);
  assertEquals(enLista(['a', 'b', 'c'], 'en'), 'a, b and c');
});
