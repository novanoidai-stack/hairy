// Ejecutar: deno test --allow-read --allow-net --sloppy-imports --no-check lib/jornadaGesto.test.ts
import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { dineroVisible, gestoDe, jornadaOlvidada, minutosAhora } from './jornadaGesto.ts';
import type { MarcaHoy } from './jornadaTypes.ts';

const zona = 'Europe/Madrid';
const ahora = new Date('2026-11-06T10:00:00+01:00').getTime();
const marca = (tipo: MarcaHoy['tipo']): MarcaHoy => ({ tipo, marcado_at: '2026-11-06T09:00:00+01:00', modalidad: 'presencial', origen: 'app' });

Deno.test('fuera y sin marcas hoy: empezar', () => {
  const g = gestoDe({ estado: 'fuera', marcas: [] }, ahora, zona);
  assertEquals(g?.fase, 'fuera');
  assertEquals(g?.principal.etiqueta, 'Empezar jornada');
  assertEquals(g?.principal.marcas, ['entrada']);
});

Deno.test('fuera con marcas hoy: ya ha terminado, y puede abrir otro turno', () => {
  const g = gestoDe({ estado: 'fuera', marcas: [marca('entrada'), marca('salida')] }, ahora, zona);
  assertEquals(g?.fase, 'terminada');
  assertEquals(g?.principal.etiqueta, 'Empezar otro turno');
});

Deno.test('trabajando sin haber descansado: lo proximo es la pausa', () => {
  const g = gestoDe({ estado: 'trabajando', desde: '2026-11-06T09:00:00+01:00', marcas: [marca('entrada')] }, ahora, zona);
  assertEquals(g?.principal.clave, 'pausa');
  assertEquals(g?.secundaria?.clave, 'terminar');
});

Deno.test('trabajando despues de una pausa: lo proximo es terminar', () => {
  const g = gestoDe({ estado: 'trabajando', desde: '2026-11-06T09:30:00+01:00', marcas: [marca('entrada'), marca('pausa_inicio'), marca('pausa_fin')] }, ahora, zona);
  assertEquals(g?.principal.clave, 'terminar');
  assertEquals(g?.secundaria?.clave, 'pausa');
});

Deno.test('en pausa: volver, y terminar cierra primero la pausa', () => {
  const g = gestoDe({ estado: 'en_pausa', desde: '2026-11-06T09:30:00+01:00', marcas: [marca('entrada'), marca('pausa_inicio')] }, ahora, zona);
  assertEquals(g?.principal.etiqueta, 'Volver');
  assertEquals(g?.secundaria?.marcas, ['pausa_fin', 'salida']);
});

Deno.test('sin ficha no hay gesto: el servidor no dejaria fichar', () => {
  assertEquals(gestoDe({ estado: 'sin_ficha', marcas: [] }, ahora, zona), null);
});

Deno.test('una jornada abierta desde ayer es una salida olvidada', () => {
  assert(jornadaOlvidada('2026-11-05T09:55:00+01:00', ahora, zona));
  const g = gestoDe({ estado: 'trabajando', desde: '2026-11-05T09:55:00+01:00', marcas: [] }, ahora, zona);
  assertEquals(g?.fase, 'olvidada');
  assertEquals(g?.principal.marcas, ['salida', 'entrada']);
});

Deno.test('un turno que cruza la medianoche no es un olvido', () => {
  const madrugada = new Date('2026-11-07T00:30:00+01:00').getTime();
  assert(!jornadaOlvidada('2026-11-06T20:00:00+01:00', madrugada, zona));
});

Deno.test('doce horas seguidas el mismo dia tampoco', () => {
  const noche = new Date('2026-11-06T22:30:00+01:00').getTime();
  assert(!jornadaOlvidada('2026-11-06T09:00:00+01:00', noche, zona));
});

Deno.test('lo trabajado avanza trabajando y se para en la pausa', () => {
  assertEquals(minutosAhora(100, 'trabajando', ahora, ahora + 5 * 60000), 105);
  assertEquals(minutosAhora(100, 'en_pausa', ahora, ahora + 5 * 60000), 100);
  assertEquals(minutosAhora(100, 'trabajando', ahora + 1000, ahora), 100);
});

Deno.test('con un solo correo, lo que el salon apaga para el equipo no se ve', () => {
  const todo = { importes: true, comision: true };
  assertEquals(dineroVisible(todo, 'employee', { mi_jornada_mostrar_comision: false }), { importes: true, comision: false });
  assertEquals(dineroVisible(todo, 'employee', { mi_jornada_mostrar_importes: false, mi_jornada_mostrar_comision: true }), { importes: false, comision: true });
  assertEquals(dineroVisible(todo, 'employee', {}).comision, false);
});

Deno.test('la direccion lo ve todo y el servidor manda si ya lo ha quitado', () => {
  assertEquals(dineroVisible({ importes: true, comision: true }, 'owner', { mi_jornada_mostrar_comision: false }).comision, true);
  assertEquals(dineroVisible({ importes: false, comision: false }, 'employee', { mi_jornada_mostrar_comision: true }).comision, false);
});
