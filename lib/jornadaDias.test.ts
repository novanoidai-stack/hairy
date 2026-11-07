// Ejecutar: deno test --allow-read --allow-net --sloppy-imports --no-check lib/jornadaDias.test.ts
import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { diasSinFichar, fechaEnZona, filasDelRegistro, jornadaSospechosa, UMBRAL_SOSPECHOSA_MIN } from './jornadaDias.ts';
import type { DiaJornada } from './jornadaTypes.ts';

// Noviembre de 2026: el domingo es el 1 y el lunes el 2.
const LUNES_A_VIERNES = [1, 2, 3, 4, 5].map((dia_semana) => ({ profesional_id: 'ana', dia_semana }));
const base = {
  horarios: LUNES_A_VIERNES,
  desde: '2026-11-01',
  hasta: '2026-11-30',
  hoy: '2026-11-07',
  zona: 'Europe/Madrid',
};
const marca = (dia: string, profesional_id = 'ana') => ({ profesional_id, dia });

Deno.test('un dia de su horario sin ninguna marca sale; uno con marca, no', () => {
  const r = diasSinFichar({ ...base, dias: [marca('2026-11-02'), marca('2026-11-04')] });
  assertEquals(r.get('ana'), ['2026-11-03', '2026-11-05', '2026-11-06']);
});

Deno.test('no sale lo que queda fuera de su horario', () => {
  const r = diasSinFichar({ ...base, hoy: '2026-11-10', dias: [marca('2026-11-06')] });
  // El 7 y el 8 son sabado y domingo.
  assertEquals(r.get('ana'), ['2026-11-09']);
});

Deno.test('no sale nada antes de la primera marca del periodo', () => {
  const r = diasSinFichar({ ...base, dias: [marca('2026-11-05')] });
  assertEquals(r.get('ana'), ['2026-11-06']);
});

Deno.test('sin ninguna marca no se dice nada: el salon quiza no ficha', () => {
  assertEquals(diasSinFichar({ ...base, dias: [] }).size, 0);
});

Deno.test('hoy no sale: aun puede fichar', () => {
  const r = diasSinFichar({ ...base, hoy: '2026-11-04', dias: [marca('2026-11-02')] });
  assertEquals(r.get('ana'), ['2026-11-03']);
});

Deno.test('tampoco sale lo que pasa de la fecha final del periodo', () => {
  const r = diasSinFichar({ ...base, hasta: '2026-11-03', dias: [marca('2026-11-02')] });
  assertEquals(r.get('ana'), ['2026-11-03']);
});

Deno.test('un festivo del salon no es un dia sin fichar', () => {
  const r = diasSinFichar({ ...base, dias: [marca('2026-11-02')], cierres: ['2026-11-03'] });
  assertEquals(r.get('ana'), ['2026-11-04', '2026-11-05', '2026-11-06']);
});

Deno.test('negocio_horarios cuenta 0 = lunes y horarios_profesional 0 = domingo', () => {
  // Cerrado el lunes (0 en negocio_horarios). El lunes 9 no sale; el martes 10, si.
  const r = diasSinFichar({
    ...base, hoy: '2026-11-11', dias: [marca('2026-11-06')],
    negocioHorarios: [{ dia_semana: 0, abierto: false }, { dia_semana: 1, abierto: true }],
  });
  assertEquals(r.get('ana'), ['2026-11-10']);
});

Deno.test('el domingo cerrado de negocio_horarios es el 6, no el 0', () => {
  const r = diasSinFichar({
    ...base, hoy: '2026-11-09', dias: [marca('2026-11-06')],
    horarios: [{ profesional_id: 'ana', dia_semana: 0 }],
    negocioHorarios: [{ dia_semana: 6, abierto: false }],
  });
  assertEquals(r.size, 0);
});

Deno.test('las vacaciones excusan todos sus dias', () => {
  const r = diasSinFichar({
    ...base, dias: [marca('2026-11-02')],
    ausencias: [{ profesional_id: 'ana', inicio: '2026-11-03T00:00:00+01:00', fin: '2026-11-05T23:59:59+01:00', tipo: 'vacaciones' }],
  });
  assertEquals(r.get('ana'), ['2026-11-06']);
});

Deno.test('el bloqueo de un dia que guarda Mi jornada, en UTC, no se come el dia siguiente', () => {
  const r = diasSinFichar({
    ...base, dias: [marca('2026-11-02')],
    ausencias: [{ profesional_id: 'ana', inicio: '2026-11-03T00:00:00+00:00', fin: '2026-11-03T23:59:59+00:00', tipo: 'otro' }],
  });
  assertEquals(r.get('ana'), ['2026-11-04', '2026-11-05', '2026-11-06']);
});

Deno.test('una cita de dos horas no excusa el dia', () => {
  const r = diasSinFichar({
    ...base, hoy: '2026-11-04', dias: [marca('2026-11-02')],
    ausencias: [{ profesional_id: 'ana', inicio: '2026-11-03T10:00:00+01:00', fin: '2026-11-03T12:00:00+01:00', tipo: 'otro' }],
  });
  assertEquals(r.get('ana'), ['2026-11-03']);
});

Deno.test('una reserva temporal de la agenda no es una ausencia', () => {
  const r = diasSinFichar({
    ...base, hoy: '2026-11-04', dias: [marca('2026-11-02')],
    ausencias: [{ profesional_id: 'ana', inicio: '2026-11-03T00:00:00+01:00', fin: '2026-11-03T23:00:00+01:00', tipo: 'reserva_temporal' }],
  });
  assertEquals(r.get('ana'), ['2026-11-03']);
});

Deno.test('la ausencia de una persona no excusa a la otra', () => {
  const r = diasSinFichar({
    ...base, hoy: '2026-11-04', dias: [marca('2026-11-02'), marca('2026-11-02', 'luz')],
    horarios: [...LUNES_A_VIERNES, ...[1, 2, 3].map((dia_semana) => ({ profesional_id: 'luz', dia_semana }))],
    ausencias: [{ profesional_id: 'ana', inicio: '2026-11-03T00:00:00+01:00', fin: '2026-11-03T23:00:00+01:00', tipo: 'baja' }],
  });
  assertEquals(r.get('ana'), undefined);
  assertEquals(r.get('luz'), ['2026-11-03']);
});

Deno.test('con personas, solo salen esas', () => {
  const r = diasSinFichar({
    ...base, hoy: '2026-11-04', dias: [marca('2026-11-02', 'luz')], personas: ['luz'],
    horarios: [...LUNES_A_VIERNES, { profesional_id: 'luz', dia_semana: 2 }],
  });
  assertEquals([...r.keys()], ['luz']);
});

Deno.test('el cambio de hora no se come ni repite un dia', () => {
  const r = diasSinFichar({
    ...base, desde: '2026-10-24', hasta: '2026-10-26', hoy: '2026-10-27', dias: [marca('2026-10-24')],
    horarios: [0, 1].map((dia_semana) => ({ profesional_id: 'ana', dia_semana })),
  });
  assertEquals(r.get('ana'), ['2026-10-25', '2026-10-26']);
});

Deno.test('el dia del salon no es el del navegador', () => {
  assertEquals(fechaEnZona(new Date('2026-11-06T23:30:00Z'), 'Europe/Madrid'), '2026-11-07');
  assertEquals(fechaEnZona(new Date('2026-11-06T23:30:00Z'), 'Atlantic/Canary'), '2026-11-06');
});

Deno.test('una jornada de 14 horas no se cree; una de 13 y media, si', () => {
  assert(jornadaSospechosa({ minutos: UMBRAL_SOSPECHOSA_MIN }));
  assert(!jornadaSospechosa({ minutos: 13.5 * 60 }));
});

const jornada = (dia: string, profesional: string, minutos = 480): DiaJornada => ({
  profesional_id: profesional, profesional, dia, minutos, minutos_pausa: 0,
  entrada: null, salida: null, en_curso: false, incidencia: false,
});

Deno.test('las filas mezclan lo fichado y lo que falta, lo ultimo arriba', () => {
  const filas = filasDelRegistro(
    [jornada('2026-11-02', 'Ana'), jornada('2026-11-04', 'Luz', 1380)],
    new Map([['ana', ['2026-11-03']]]),
    new Map([['ana', 'Ana']]),
  );
  assertEquals(filas.map((f) => f.dia), ['2026-11-04', '2026-11-03', '2026-11-02']);
  assertEquals(filas[0].sospechosa, true);
  assertEquals(filas[1].jornada, null);
  assertEquals(filas[1].profesional, 'Ana');
});

Deno.test('el mismo dia se ordena por nombre, y las claves no se repiten', () => {
  const filas = filasDelRegistro(
    [jornada('2026-11-02', 'Zoe'), jornada('2026-11-02', 'Ana')],
    new Map([['luz', ['2026-11-02']]]),
    new Map(),
  );
  assertEquals(filas.map((f) => f.profesional), ['Ana', 'Profesional', 'Zoe']);
  assertEquals(new Set(filas.map((f) => f.clave)).size, 3);
});
