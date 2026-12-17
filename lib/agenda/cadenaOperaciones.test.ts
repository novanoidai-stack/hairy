import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  esEslabonPosterior,
  idsParaCancelar,
  idsParaEstado,
  idsParaNoVino,
  idsParaRestaurar,
  inicioTrasCadena,
  siguienteOrden,
  tramosDeLaCadena,
  type CitaOperable,
} from './cadenaOperaciones.ts';

const iso = (h: string) => new Date(`2026-11-06T${h}:00`).toISOString();

function c(id: string, orden: number, ini: string, fin: string, extra: Partial<CitaOperable> = {}): CitaOperable {
  return {
    id,
    inicio: iso(ini),
    fin: iso(fin),
    grupo_id: 'G',
    orden_en_grupo: orden,
    cliente_id: 'cli',
    estado: 'confirmada',
    ...extra,
  };
}

const CADENA = [c('A', 0, '10:00', '10:30'), c('B', 1, '10:30', '11:00'), c('C', 2, '11:00', '11:30')];

Deno.test('el estado del primer tramo arrastra a toda la cadena', () => {
  assertEquals(idsParaEstado(CADENA[0], CADENA), ['A', 'B', 'C']);
});

Deno.test('el estado de un tramo intermedio solo le afecta a el', () => {
  assertEquals(idsParaEstado(CADENA[1], CADENA), ['B']);
});

Deno.test('una cita suelta se opera sola', () => {
  const a = c('A', 0, '10:00', '10:30', { grupo_id: null });
  assertEquals(idsParaEstado(a, [a]), ['A']);
  assertEquals(idsParaCancelar(a, [a]), ['A']);
  assertEquals(idsParaNoVino(a, [a]), ['A']);
});

Deno.test('cancelar se lleva la visita entera', () => {
  assertEquals(idsParaCancelar(CADENA[1], CADENA), ['A', 'B', 'C']);
});

Deno.test('cancelar no arrastra lo ya cobrado ni terminado', () => {
  const todas = [
    c('A', 0, '10:00', '10:30', { cobrada: true }),
    c('B', 1, '10:30', '11:00', { estado: 'completada' }),
    c('C', 2, '11:00', '11:30'),
  ];
  assertEquals(idsParaCancelar(todas[2], todas), ['C']);
});

Deno.test('una cadena sin clienta tambien se cancela entera', () => {
  const todas = CADENA.map((x) => ({ ...x, cliente_id: null }));
  assertEquals(idsParaCancelar(todas[0], todas), ['A', 'B', 'C']);
});

Deno.test('en un grupo cada persona se cancela sola', () => {
  const todas = [
    c('Novia', 0, '10:00', '11:00', { cliente_id: 'c1' }),
    c('Madrina', 1, '10:00', '11:00', { cliente_id: 'c2' }),
  ];
  assertEquals(idsParaCancelar(todas[0], todas), ['Novia']);
});

Deno.test('restaurar devuelve lo cancelado con ella y nada mas', () => {
  const todas = [
    c('A', 0, '10:00', '10:30', { estado: 'cancelada' }),
    c('B', 1, '10:30', '11:00', { estado: 'cancelada' }),
    c('C', 2, '11:00', '11:30', { estado: 'completada' }),
  ];
  assertEquals(idsParaRestaurar(todas[0], todas), ['A', 'B']);
});

Deno.test('no vino se salta lo anulado', () => {
  const todas = [
    c('A', 0, '10:00', '10:30'),
    c('B', 1, '10:30', '11:00', { estado: 'cancelada' }),
    c('C', 2, '11:00', '11:30'),
  ];
  assertEquals(idsParaNoVino(todas[0], todas), ['A', 'C']);
});

Deno.test('sin agenda cargada se opera solo la abierta', () => {
  assertEquals(idsParaCancelar(CADENA[0], null), ['A']);
  assertEquals(idsParaRestaurar(CADENA[0], null), ['A']);
  assertEquals(idsParaNoVino(CADENA[0], null), ['A']);
});

Deno.test('tramos en orden aunque lleguen revueltos', () => {
  assertEquals(tramosDeLaCadena(CADENA[0], [CADENA[2], CADENA[0], CADENA[1]]).map((x) => x.id), ['A', 'B', 'C']);
});

Deno.test('lo nuevo se añade tras el ultimo tramo vivo', () => {
  assertEquals(inicioTrasCadena(CADENA[0], CADENA).toISOString(), iso('11:30'));
  const anulado = [CADENA[0], { ...CADENA[1], estado: 'cancelada' }];
  assertEquals(inicioTrasCadena(CADENA[0], anulado).toISOString(), iso('10:30'));
});

Deno.test('una cita suelta se encadena tras su fin, con orden 1', () => {
  const a = c('A', 0, '10:00', '10:30', { grupo_id: null });
  assertEquals(inicioTrasCadena(a, [a]).toISOString(), iso('10:30'));
  assertEquals(siguienteOrden(a, [a]), 1);
});

Deno.test('el orden sigue al mayor, aunque haya huecos', () => {
  assertEquals(siguienteOrden(CADENA[0], [CADENA[0], { ...CADENA[2], orden_en_grupo: 7 }]), 8);
});

Deno.test('el segundo tramo es posterior; el primero, no', () => {
  assertEquals(esEslabonPosterior(CADENA[0], CADENA), false);
  assertEquals(esEslabonPosterior(CADENA[1], CADENA), true);
});

Deno.test('si el primer tramo se anulo, el segundo pasa a ser el primero', () => {
  const todas = [{ ...CADENA[0], estado: 'cancelada' }, CADENA[1], CADENA[2]];
  assertEquals(esEslabonPosterior(todas[1], todas), false);
});

Deno.test('en un grupo nadie es posterior: son personas distintas', () => {
  const todas = [
    c('Novia', 0, '10:00', '11:00', { cliente_id: 'c1' }),
    c('Madrina', 1, '10:00', '11:00', { cliente_id: 'c2' }),
  ];
  assertEquals(esEslabonPosterior(todas[1], todas), false);
});
