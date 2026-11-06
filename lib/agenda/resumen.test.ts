import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { alertasDeReposo, picoDeReposos, usoDeReposos, usoGlobalDeReposos } from './resumen.ts';
import { cita, iso, tinte } from './fixturesAgenda.ts';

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

Deno.test('pico de reposos: clientas a la vez y a que hora', () => {
  const r = picoDeReposos([
    tinte('a', '10:00', '10:10', '11:00', '11:10'),
    tinte('b', '10:10', '10:20', '11:10', '11:20'),
    tinte('c', '10:20', '10:30', '11:20', '11:30'),
  ]);
  assertEquals(r.clientas, 3);
  assertEquals(new Date(r.inicioMs).toISOString(), iso('10:30'));
});

Deno.test('pico de reposos: dos reposos seguidos no coinciden', () => {
  const r = picoDeReposos([tinte('a', '10:00', '10:10', '10:30', '10:40'), tinte('b', '10:20', '10:30', '11:00', '11:10')]);
  assertEquals(r.clientas, 1);
});

Deno.test('pico de reposos: canceladas y no-show no cuentan', () => {
  const r = picoDeReposos([
    tinte('a', '10:00', '10:10', '11:00', '11:10', { estado: 'cancelada' }),
    tinte('b', '10:00', '10:10', '11:00', '11:10', { estado: 'no_presentada' }),
  ]);
  assertEquals(r.clientas, 0);
});

Deno.test('alerta de reposo: mas de N, por persona', () => {
  const citas = [
    tinte('a', '10:00', '10:10', '11:00', '11:10'),
    tinte('b', '10:10', '10:20', '11:10', '11:20'),
    tinte('c', '10:20', '10:30', '11:20', '11:30'),
    tinte('z', '10:00', '10:10', '11:00', '11:10', { profesional_id: 'p2' }),
  ];
  assertEquals([...alertasDeReposo(citas, 2).keys()], ['p1']);
  assertEquals(alertasDeReposo(citas, 3).size, 0);
});
