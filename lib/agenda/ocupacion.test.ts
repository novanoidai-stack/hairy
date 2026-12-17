import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { contextoDelDia } from './contextoDia.ts';
import { ocupacionDelDia, textoFaltan, textoLibre } from './ocupacion.ts';
import { cita, DIA, iso, tinte } from './fixturesAgenda.ts';

// negocio_horarios: 0 es lunes. horarios_profesional: 0 es domingo.
const horarios = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dia_semana: d, abierto: true, apertura: '09:00:00', cierre: '20:00:00' }));
const ctx = (extra: any = {}) => contextoDelDia(DIA, { citas: [], horarios, horariosProf: [], cierres: [], bloqueos: [], ...extra });
const una = [{ id: 'p1' }];
const otra = (id: string, a: string, b: string, extra: any = {}) => ({ ...cita(id, a, b), profesional_id: 'p2', ...extra });

Deno.test('dia vacio: toda la capacidad libre', () => {
  const o = ocupacionDelDia(ctx(), una);
  assertEquals([o.capacidadMin, o.ocupadoMin, o.fraccion, o.citas], [660, 0, 0, 0]);
});

Deno.test('una hora de trabajo en once de horario', () => {
  const o = ocupacionDelDia(ctx({ citas: [cita('a', '10:00', '11:00')] }), una);
  assertEquals([o.ocupadoMin, o.citas], [60, 1]);
  assertEquals(Math.round(o.fraccion * 1000) / 1000, 0.091);
});

Deno.test('el reposo no ocupa: en el cabe otra cita', () => {
  const o = ocupacionDelDia(ctx({ citas: [tinte('a', '10:00', '10:30', '11:30', '12:00')] }), una);
  assertEquals(o.ocupadoMin, 60);
});

Deno.test('la cita que entra en el reposo si ocupa', () => {
  const o = ocupacionDelDia(ctx({ citas: [tinte('a', '10:00', '10:30', '11:30', '12:00'), cita('b', '10:40', '11:10')] }), una);
  assertEquals([o.ocupadoMin, o.citas], [90, 2]);
});

Deno.test('dos citas a la vez no cuentan doble', () => {
  const o = ocupacionDelDia(ctx({ citas: [cita('a', '10:00', '11:00'), cita('b', '10:30', '11:30')] }), una);
  assertEquals(o.ocupadoMin, 90);
});

Deno.test('canceladas y no-shows dejan el hueco libre', () => {
  const o = ocupacionDelDia(ctx({ citas: [cita('a', '10:00', '11:00', { estado: 'cancelada' }), cita('b', '12:00', '13:00', { estado: 'no_presentada' })] }), una);
  assertEquals([o.ocupadoMin, o.citas], [0, 0]);
});

Deno.test('un bloqueo no es capacidad', () => {
  const b = { id: 'k', profesional_id: 'p1', tipo: 'descanso', motivo: null, inicio: iso('14:00'), fin: iso('15:00') };
  assertEquals(ocupacionDelDia(ctx({ bloqueos: [b] }), una).capacidadMin, 600);
});

Deno.test('media jornada: la capacidad es la de su turno', () => {
  const turno = { profesional_id: 'p1', dia_semana: DIA.getDay(), hora_inicio: '09:00:00', hora_fin: '14:00:00', turno: 1 };
  const o = ocupacionDelDia(ctx({ horariosProf: [turno], citas: [cita('a', '09:00', '14:00')] }), una);
  assertEquals([o.capacidadMin, o.fraccion], [300, 1]);
});

Deno.test('una cita fuera de horario no infla el dia', () => {
  const o = ocupacionDelDia(ctx({ citas: [cita('a', '19:30', '20:30')] }), una);
  assertEquals(o.ocupadoMin, 30);
});

Deno.test('dia cerrado: sin capacidad y sin dividir por cero', () => {
  const fecha = `${DIA.getFullYear()}-${String(DIA.getMonth() + 1).padStart(2, '0')}-${String(DIA.getDate()).padStart(2, '0')}`;
  const o = ocupacionDelDia(ctx({ cierres: [{ fecha, motivo: 'Fiesta' }], citas: [cita('a', '10:00', '11:00')] }), una);
  assertEquals([o.capacidadMin, o.fraccion, o.citas], [0, 0, 1]);
});

Deno.test('el equipo suma; la persona enfocada, no', () => {
  const x = ctx({ citas: [cita('a', '10:00', '11:00'), otra('b', '10:00', '12:00')] });
  assertEquals(ocupacionDelDia(x, [{ id: 'p1' }, { id: 'p2' }]).ocupadoMin, 180);
  assertEquals(ocupacionDelDia(x, [{ id: 'p2' }]).ocupadoMin, 120);
  assertEquals(ocupacionDelDia(x, [{ id: 'p2' }]).citas, 1);
});

Deno.test('con un filtro cuenta solo lo que pasa, sobre la misma capacidad', () => {
  const x = ctx({ citas: [cita('a', '10:00', '11:00', { servicio_id: 's1' }), cita('b', '12:00', '13:00', { servicio_id: 's2' })] });
  const o = ocupacionDelDia(x, una, (c: any) => c.servicio_id === 's1');
  assertEquals([o.capacidadMin, o.ocupadoMin, o.citas], [660, 60, 1]);
});

const conLibre = (capacidadMin: number, ocupadoMin: number) => ({ capacidadMin, ocupadoMin, fraccion: 0, citas: 0 });

Deno.test('lo que queda por vender, en palabras', () => {
  assertEquals(textoLibre(conLibre(660, 0)), '11 h libres');
  assertEquals(textoLibre(conLibre(660, 590)), '1 h libre');
  assertEquals(textoLibre(conLibre(660, 620)), '40 min libres');
  assertEquals(textoLibre(conLibre(660, 650)), 'Lleno');
  assertEquals(textoLibre(conLibre(0, 0)), '');
});

Deno.test('quien falta, en una celda', () => {
  assertEquals(textoFaltan([]), '');
  assertEquals(textoFaltan(['Sofía Ramos']), 'Sin Sofía');
  assertEquals(textoFaltan(['Sofía Ramos', 'Ana Vidal']), 'Sin Sofía y Ana');
  assertEquals(textoFaltan(['A', 'B', 'C']), 'Faltan 3');
});
