import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { cierreDe, franjaEn, franjasDeProfesional, horarioSalonDe, turnosDe } from './franjas.ts';
import { fueraDeHorario } from './franjas.ts';
import { DIA, iso } from './fixturesAgenda.ts';

const rango = { iniMin: 480, finMin: 1320 };
const base = {
  dia: DIA,
  rango,
  profesionalId: 'p1',
  turnos: [],
  horarioSalon: { abierto: true, apertura: '09:00', cierre: '20:00' },
  cierre: null,
  bloqueos: [],
};

Deno.test('los dos convenios de dia de la semana', () => {
  // 6 nov 2026 es viernes: getDay() = 5.
  assertEquals(horarioSalonDe([{ dia_semana: 4, abierto: true }, { dia_semana: 5, abierto: false }], DIA)?.abierto, true);
  assertEquals(turnosDe([{ profesional_id: 'p1', dia_semana: 5, hora_inicio: '09:00', hora_fin: '14:00' }], 'p1', DIA).length, 1);
  assertEquals(turnosDe([{ profesional_id: 'p1', dia_semana: 4, hora_inicio: '09:00', hora_fin: '14:00' }], 'p1', DIA).length, 0);
});

Deno.test('horas cerradas: antes de abrir y despues de cerrar', () => {
  const f = franjasDeProfesional(base);
  assertEquals(f.map((x) => [x.clase, x.iniMin, x.finMin]), [
    ['cerrado', 480, 540],
    ['cerrado', 1200, 1320],
  ]);
});

Deno.test('dia cerrado por horario semanal: una sola franja con el motivo', () => {
  const f = franjasDeProfesional({ ...base, horarioSalon: { abierto: false } });
  assertEquals(f.length, 1);
  assertEquals(f[0].clase, 'cerrado');
  assertEquals(f[0].motivo, 'El salón no abre este día');
});

Deno.test('festivo: manda sobre el horario y dice el motivo', () => {
  const cierre = cierreDe([{ fecha: '2026-11-06', motivo: 'Fiesta local' }], DIA);
  const f = franjasDeProfesional({ ...base, cierre });
  assertEquals(f.length, 1);
  assertEquals(f[0].motivo, 'Fiesta local');
});

Deno.test('profesional sin horario: sigue al salon, sin franjas de jornada', () => {
  const f = franjasDeProfesional(base);
  assert(f.every((x) => x.clase !== 'fuera'));
});

Deno.test('profesional que libra ese dia: tiene horario, pero no hoy', () => {
  const f = franjasDeProfesional({
    ...base,
    turnos: [{ profesional_id: 'p1', dia_semana: 1, hora_inicio: '09:00', hora_fin: '14:00' }],
  });
  const fuera = f.find((x) => x.clase === 'fuera');
  assertEquals(fuera?.motivo, 'No trabaja este día');
});

Deno.test('jornada partida: pausa entre turnos y fuera antes y despues', () => {
  const f = franjasDeProfesional({
    ...base,
    turnos: [
      { profesional_id: 'p1', dia_semana: 5, hora_inicio: '10:00', hora_fin: '14:00', turno: 1 },
      { profesional_id: 'p1', dia_semana: 5, hora_inicio: '16:00', hora_fin: '19:00', turno: 2 },
    ],
  });
  assertEquals(
    f.filter((x) => x.clase === 'fuera').map((x) => [x.iniMin, x.finMin]),
    [[540, 600], [1140, 1200]],
  );
  const pausa = f.find((x) => x.clase === 'pausa');
  assertEquals([pausa?.iniMin, pausa?.finMin, pausa?.motivo], [840, 960, 'Pausa de comida']);
});

Deno.test('bloqueo de varios dias: se recorta al rango del dia', () => {
  const ayer = new Date(DIA);
  ayer.setDate(ayer.getDate() - 2);
  const manana = new Date(DIA);
  manana.setDate(manana.getDate() + 2);
  const f = franjasDeProfesional({
    ...base,
    bloqueos: [{ id: 'b', profesional_id: 'p1', tipo: 'baja', inicio: ayer.toISOString(), fin: manana.toISOString() }],
  });
  const b = f.find((x) => x.real);
  assertEquals([b?.iniMin, b?.finMin], [480, 1320]);
});

Deno.test('bloqueos de otro profesional u otro dia no entran', () => {
  const otroDia = new Date(DIA);
  otroDia.setDate(otroDia.getDate() + 3);
  const f = franjasDeProfesional({
    ...base,
    bloqueos: [
      { id: 'x', profesional_id: 'p2', tipo: 'reunion', inicio: iso('10:00'), fin: iso('11:00') },
      { id: 'y', profesional_id: 'p1', tipo: 'reunion', inicio: otroDia.toISOString(), fin: otroDia.toISOString() },
    ],
  });
  assert(f.every((x) => !x.real));
});

Deno.test('clases: descanso es pausa y la reserva temporal tiene la suya', () => {
  const f = franjasDeProfesional({
    ...base,
    bloqueos: [
      { id: 'a', profesional_id: 'p1', tipo: 'descanso', inicio: iso('12:00'), fin: iso('12:30') },
      { id: 'b', profesional_id: 'p1', tipo: 'reserva_temporal', inicio: iso('13:00'), fin: iso('13:30') },
      { id: 'c', profesional_id: 'p1', tipo: 'formacion', inicio: iso('15:00'), fin: iso('16:00') },
    ],
  });
  assertEquals(f.find((x) => x.id === 'a')?.clase, 'pausa');
  assertEquals(f.find((x) => x.id === 'b')?.clase, 'reserva');
  assertEquals(f.find((x) => x.id === 'c')?.clase, 'bloqueo');
});

Deno.test('dos bloqueos que se solapan: el segundo aparta su texto', () => {
  const f = franjasDeProfesional({
    ...base,
    bloqueos: [
      { id: 'a', profesional_id: 'p1', tipo: 'reunion', inicio: iso('12:00'), fin: iso('13:00') },
      { id: 'b', profesional_id: 'p1', tipo: 'formacion', inicio: iso('12:30'), fin: iso('13:30') },
    ],
  });
  assertEquals(f.find((x) => x.id === 'a')?.fila, 0);
  assertEquals(f.find((x) => x.id === 'b')?.fila, 1);
});

Deno.test('franjaEn: lo mas concreto gana', () => {
  const f = franjasDeProfesional({
    ...base,
    turnos: [{ profesional_id: 'p1', dia_semana: 5, hora_inicio: '10:00', hora_fin: '14:00' }],
    bloqueos: [{ id: 'b', profesional_id: 'p1', tipo: 'reunion', inicio: iso('09:30'), fin: iso('10:30') }],
  });
  assertEquals(franjaEn(f, 570, 600)?.id, 'b');
  assertEquals(franjaEn(f, 700, 720), null);
});

Deno.test('fuera de horario: basta con que una parte caiga en lo cerrado', () => {
  const f = [{ clase: 'cerrado', iniMin: 1200, finMin: 1260 }, { clase: 'bloqueo', iniMin: 840, finMin: 900 }] as any;
  assertEquals(fueraDeHorario(1170, 1230, f), true);
  assertEquals(fueraDeHorario(1140, 1200, f), false);
  // Un bloqueo no es horas cerradas: tiene su propio aviso al soltar.
  assertEquals(fueraDeHorario(840, 900, f), false);
});
