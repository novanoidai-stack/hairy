import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { usoDeReposos, usoGlobalDeReposos } from './resumen.ts';
import { cita, tinte } from './fixturesAgenda.ts';

Deno.test('reposo sin aprovechar', () => {
  const r = usoDeReposos([tinte('a', '10:00', '10:30', '11:30', '12:00')]);
  assertEquals(r.p1, { totalMin: 60, usadoMin: 0 });
});

Deno.test('una cita dentro cuenta como aprovechado', () => {
  const r = usoDeReposos([tinte('a', '10:00', '10:30', '11:30', '12:00'), cita('b', '10:30', '11:00')]);
  assertEquals(r.p1, { totalMin: 60, usadoMin: 30 });
});

Deno.test('el reposo de una cita anidada no se cuenta dos veces', () => {
  const r = usoDeReposos([
    tinte('a', '10:00', '10:30', '11:30', '12:00'),
    tinte('b', '10:30', '10:40', '11:10', '11:20'),
  ]);
  assertEquals(r.p1.totalMin, 60);
});

Deno.test('solo citas confirmadas', () => {
  assertEquals(usoDeReposos([tinte('a', '10:00', '10:30', '11:30', '12:00', { estado: 'pendiente' })]), {});
});

Deno.test('uso global: porcentaje, y null sin reposos', () => {
  assertEquals(usoGlobalDeReposos({ a: { totalMin: 60, usadoMin: 30 } })?.pct, 50);
  assertEquals(usoGlobalDeReposos({}), null);
});
