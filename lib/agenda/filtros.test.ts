import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { hayFiltros, pasaFiltros, SIN_FILTROS } from './filtros.ts';

const c = { servicio_id: 's1', estado: 'confirmada', cobrada: false };

Deno.test('sin filtros pasa todo', () => {
  assertEquals(pasaFiltros(c, SIN_FILTROS), true);
  assertEquals(hayFiltros(SIN_FILTROS), false);
});

Deno.test('por servicio', () => {
  assertEquals(pasaFiltros(c, { servicio: 's2', estado: 'todos' }), false);
  assertEquals(pasaFiltros(c, { servicio: 's1', estado: 'todos' }), true);
});

Deno.test('cobradas y sin cobrar', () => {
  assertEquals(pasaFiltros({ ...c, cobrada: true }, { servicio: 'todos', estado: 'cobradas' }), true);
  assertEquals(pasaFiltros(c, { servicio: 'todos', estado: 'cobradas' }), false);
  assertEquals(pasaFiltros(c, { servicio: 'todos', estado: 'sin_cobrar' }), true);
  assertEquals(pasaFiltros({ ...c, estado: 'cancelada' }, { servicio: 'todos', estado: 'sin_cobrar' }), false);
});

Deno.test('por estado', () => {
  assertEquals(pasaFiltros(c, { servicio: 'todos', estado: 'confirmada' }), true);
  assertEquals(pasaFiltros(c, { servicio: 'todos', estado: 'pendiente' }), false);
});
