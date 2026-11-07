import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { aplicarOrden, columnasDelDia, iniciales, moverColumna, nombreCorto } from './columnas.ts';
import { DIA, iso } from './fixturesAgenda.ts';

const rango = { iniMin: 540, finMin: 1200 };
const p = (id: string, activo = true) => ({ id, nombre: id, activo });
const base = { dia: DIA, rango, foco: 'todos', citasDelDia: [], bloqueos: [] };

const todoElDia = (id: string) => ({
  profesional_id: id,
  tipo: 'vacaciones',
  inicio: iso('00:00'),
  fin: iso('23:59'),
});

Deno.test('12 profesionales: 12 columnas', () => {
  const profesionales = Array.from({ length: 12 }, (_, i) => p(`p${i}`));
  assertEquals(columnasDelDia({ ...base, profesionales }).columnas.length, 12);
});

Deno.test('vacaciones todo el dia: sin columna, pero se sabe que existe', () => {
  const r = columnasDelDia({ ...base, profesionales: [p('a'), p('b')], bloqueos: [todoElDia('a')] });
  assertEquals(r.columnas.map((x) => x.id), ['b']);
  assertEquals(r.ausentes.map((x) => x.id), ['a']);
});

Deno.test('vacaciones que acaban a media manana: la columna se queda', () => {
  const r = columnasDelDia({
    ...base,
    profesionales: [p('a')],
    bloqueos: [{ profesional_id: 'a', tipo: 'vacaciones', inicio: iso('00:00'), fin: iso('11:00') }],
  });
  assertEquals(r.columnas.length, 1);
});

Deno.test('vacaciones con una cita viva ese dia: la cita no desaparece', () => {
  const r = columnasDelDia({
    ...base,
    profesionales: [p('a')],
    bloqueos: [todoElDia('a')],
    citasDelDia: [{ profesional_id: 'a', estado: 'confirmada' }],
  });
  assertEquals(r.columnas.length, 1);
});

Deno.test('vacaciones con una cita cancelada: no cuenta', () => {
  const r = columnasDelDia({
    ...base,
    profesionales: [p('a')],
    bloqueos: [todoElDia('a')],
    citasDelDia: [{ profesional_id: 'a', estado: 'cancelada' }],
  });
  assertEquals(r.columnas.length, 0);
});

Deno.test('profesional dado de baja con citas: sigue teniendo columna ese dia', () => {
  const r = columnasDelDia({
    ...base,
    profesionales: [p('a', false), p('b')],
    citasDelDia: [{ profesional_id: 'a', estado: 'confirmada' }],
  });
  assertEquals(r.columnas.map((x) => x.id), ['a', 'b']);
});

Deno.test('profesional dado de baja sin citas: fuera', () => {
  assertEquals(columnasDelDia({ ...base, profesionales: [p('a', false)] }).columnas.length, 0);
});

Deno.test('foco: una sola columna y sin ausentes', () => {
  const r = columnasDelDia({ ...base, foco: 'b', profesionales: [p('a'), p('b')], bloqueos: [todoElDia('a')] });
  assertEquals(r.columnas.map((x) => x.id), ['b']);
  assertEquals(r.ausentes.length, 0);
});

Deno.test('citas sin profesional: se avisa para abrirles columna', () => {
  const r = columnasDelDia({ ...base, profesionales: [p('a')], citasDelDia: [{ profesional_id: null, estado: 'confirmada' }] });
  assertEquals(r.haySinAsignar, true);
});

Deno.test('orden guardado, y quien no esta va al final', () => {
  assertEquals(aplicarOrden([p('a'), p('b'), p('c')], ['c', 'a']).map((x) => x.id), ['c', 'a', 'b']);
  assertEquals(aplicarOrden([p('a'), p('b')], []).map((x) => x.id), ['a', 'b']);
});

Deno.test('mover columna: un puesto y sin salirse', () => {
  assertEquals(moverColumna(['a', 'b', 'c'], 'b', -1), ['b', 'a', 'c']);
  assertEquals(moverColumna(['a', 'b', 'c'], 'a', -1), ['a', 'b', 'c']);
  assertEquals(moverColumna(['a', 'b', 'c'], 'c', 1), ['a', 'b', 'c']);
});

Deno.test('nombre corto: distingue a las que se llaman igual', () => {
  const todos = [{ nombre: 'María López' }, { nombre: 'María Ruiz' }, { nombre: 'Laura Gil' }];
  assertEquals(nombreCorto(todos[0], todos), 'María L.');
  assertEquals(nombreCorto(todos[2], todos), 'Laura');
  assertEquals(nombreCorto({ nombre: 'Ana', rol: 'Oficial mayor' }, [{ nombre: 'Ana' }, { nombre: 'Ana' }]), 'Ana (Oficial)');
});

Deno.test('iniciales', () => {
  assertEquals(iniciales('María López Gil'), 'ML');
  assertEquals(iniciales(''), '?');
});
