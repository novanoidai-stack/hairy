import { assertEquals } from 'jsr:@std/assert@0.224.0';
import { agruparConceptos, aPendiente, clasificarPendientes, estaPorCobrar, type CitaPendiente } from './pendientes.ts';

const cita = (over: Partial<CitaPendiente>): CitaPendiente => ({
  id: 'a', inicio: '2026-11-06T10:00:00', clienteId: 'c1', clienteNombre: 'Ana', profesionalNombre: 'Lu',
  servicioNombre: 'Corte', precioCents: 2000, senalCents: 0, pendienteCents: 2000, grupoId: null, ordenEnGrupo: null, ...over,
});

Deno.test('estaPorCobrar: el libro de cobros manda aunque citas.cobrada siga en false', () => {
  assertEquals(estaPorCobrar({ id: '1', inicio: '', cobrada: false, estado: 'completada', cobros: [{ estado: 'completado' }] }), false);
  assertEquals(estaPorCobrar({ id: '1', inicio: '', cobrada: false, estado: 'completada', cobros: [{ estado: 'anulado' }] }), true);
  assertEquals(estaPorCobrar({ id: '1', inicio: '', cobrada: false, estado: 'completada', cobros: [] }), true);
});

Deno.test('estaPorCobrar: ni canceladas, ni no vino, ni ya cobradas', () => {
  assertEquals(estaPorCobrar({ id: '1', inicio: '', cobrada: true, estado: 'completada' }), false);
  assertEquals(estaPorCobrar({ id: '1', inicio: '', cobrada: false, estado: 'cancelada' }), false);
  assertEquals(estaPorCobrar({ id: '1', inicio: '', cobrada: false, estado: 'no_presentada' }), false);
  assertEquals(estaPorCobrar({ id: '1', inicio: '', cobrada: false, estado: 'pendiente' }), true);
});

Deno.test('aPendiente descuenta solo la senal pagada y no baja de cero', () => {
  const p = aPendiente({
    id: '1', inicio: '2026-11-06T10:00:00', servicios: { nombre: 'Tinte', precio: 45.5 },
    pagos: [
      { tipo: 'senal', importe_cents: 1000, estado: 'pagado' },
      { tipo: 'senal', importe_cents: 500, estado: 'pendiente' },
      { tipo: 'otro', importe_cents: 999, estado: 'pagado' },
    ],
  });
  assertEquals(p.precioCents, 4550);
  assertEquals(p.senalCents, 1000);
  assertEquals(p.pendienteCents, 3550);
  assertEquals(aPendiente({ id: '2', inicio: '', servicios: { precio: 5 }, pagos: [{ tipo: 'senal', importe_cents: 900, estado: 'paid' }] }).pendienteCents, 0);
});

Deno.test('aPendiente entiende relaciones que llegan como lista', () => {
  const p = aPendiente({ id: '1', inicio: '', clientes: [{ nombre: 'Ana' }], servicios: [{ nombre: 'Corte', precio: 10 }] });
  assertEquals(p.clienteNombre, 'Ana');
  assertEquals(p.precioCents, 1000);
});

Deno.test('agruparConceptos: la misma clienta el mismo dia es un concepto, en dias distintos no', () => {
  const c = agruparConceptos([
    cita({ id: 'a', inicio: '2026-11-06T10:00:00' }),
    cita({ id: 'b', inicio: '2026-11-06T11:00:00' }),
    cita({ id: 'c', inicio: '2026-10-01T11:00:00' }),
  ]);
  assertEquals(c.length, 2);
  assertEquals(c.find((x) => x.items.length === 2)?.pendienteCents, 4000);
});

Deno.test('agruparConceptos: una cadena va junta y por su orden aunque cruce clientas', () => {
  const c = agruparConceptos([
    cita({ id: 'b', grupoId: 'g', ordenEnGrupo: 2, clienteId: 'c2' }),
    cita({ id: 'a', grupoId: 'g', ordenEnGrupo: 1 }),
  ]);
  assertEquals(c.length, 1);
  assertEquals(c[0].items.map((i) => i.id), ['a', 'b']);
});

Deno.test('agruparConceptos: sin clienta cada cita va sola', () => {
  assertEquals(agruparConceptos([cita({ id: 'a', clienteId: null }), cita({ id: 'b', clienteId: null })]).length, 2);
});

Deno.test('clasificarPendientes separa ahora, luego y anteriores, y deja fuera manana', () => {
  const ahora = new Date('2026-11-06T12:00:00');
  const p = clasificarPendientes([
    cita({ id: 'a', clienteId: 'c1', inicio: '2026-11-06T09:00:00' }),
    cita({ id: 'b', clienteId: 'c2', inicio: '2026-11-06T11:30:00' }),
    cita({ id: 'c', clienteId: 'c3', inicio: '2026-11-06T17:00:00' }),
    cita({ id: 'd', clienteId: 'c4', inicio: '2026-11-05T17:00:00' }),
    cita({ id: 'e', clienteId: 'c5', inicio: '2026-11-07T10:00:00' }),
  ], ahora);
  assertEquals(p.ahora.map((x) => x.items[0].id), ['b', 'a']);
  assertEquals(p.luegoHoy.map((x) => x.items[0].id), ['c']);
  assertEquals(p.anteriores.map((x) => x.items[0].id), ['d']);
  assertEquals(p.totalHoyCents, 6000);
  assertEquals(p.totalAnterioresCents, 2000);
  assertEquals(p.citasAnteriores, 1);
});
