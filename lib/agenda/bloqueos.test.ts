import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  citasBajoBloqueo,
  errorDePlan,
  rangosDeBloqueo,
  recurrenciaJson,
  sumarHora,
  type PlanBloqueo,
} from './bloqueos.ts';

function plan(p: Partial<PlanBloqueo> = {}): PlanBloqueo {
  return { desde: '2026-11-06', todoElDia: false, horaInicio: '10:00', horaFin: '11:00', ...p };
}

const local = (d: string, h: string) => new Date(`${d}T${h}:00`).toISOString();

Deno.test('un rato de un dia es un rango', () => {
  assertEquals(rangosDeBloqueo(plan()), [{ inicio: local('2026-11-06', '10:00'), fin: local('2026-11-06', '11:00') }]);
});

Deno.test('todo el dia va de 00:00 a 23:59, como en Equipo', () => {
  const [r] = rangosDeBloqueo(plan({ todoElDia: true }));
  assertEquals(r, { inicio: local('2026-11-06', '00:00'), fin: local('2026-11-06', '23:59') });
});

Deno.test('unas vacaciones son una fila por dia', () => {
  const r = rangosDeBloqueo(plan({ todoElDia: true, hasta: '2026-11-09' }));
  assertEquals(r.length, 4);
  assertEquals(r[3].inicio, local('2026-11-09', '00:00'));
});

Deno.test('repetir los lunes y miercoles', () => {
  const r = rangosDeBloqueo(plan({
    desde: '2026-11-02',
    repeticion: { frecuencia: 'semanal', diasSemana: [1, 3], diaMes: 1, hasta: '2026-11-11' },
  }));
  assertEquals(r.map((x) => new Date(x.inicio).getDate()), [2, 4, 9, 11]);
});

Deno.test('cada dos semanas salta una', () => {
  const r = rangosDeBloqueo(plan({
    desde: '2026-11-02',
    repeticion: { frecuencia: 'bisemanal', diasSemana: [1], diaMes: 1, hasta: '2026-11-30' },
  }));
  assertEquals(r.map((x) => new Date(x.inicio).getDate()), [2, 16, 30]);
});

Deno.test('mensual cae el dia pedido', () => {
  const r = rangosDeBloqueo(plan({
    desde: '2026-11-01',
    repeticion: { frecuencia: 'mensual', diasSemana: [], diaMes: 15, hasta: '2027-01-31' },
  }));
  assertEquals(r.map((x) => new Date(x.inicio).getMonth()), [10, 11, 0]);
});

Deno.test('diaria cuenta todos', () => {
  const r = rangosDeBloqueo(plan({
    repeticion: { frecuencia: 'diaria', diasSemana: [], diaMes: 1, hasta: '2026-11-08' },
  }));
  assertEquals(r.length, 3);
});

Deno.test('una repeticion que no cae en ningun dia devuelve vacio y se explica', () => {
  const p = plan({
    desde: '2026-11-03',
    repeticion: { frecuencia: 'semanal', diasSemana: [1], diaMes: 1, hasta: '2026-11-05' },
  });
  assertEquals(rangosDeBloqueo(p), []);
  assertEquals(errorDePlan(p, ['P1']), 'La repetición no cae en ningún día de ese periodo. Revisa las fechas.');
});

Deno.test('el json de recurrencia es el que lee Equipo', () => {
  assertEquals(
    JSON.parse(recurrenciaJson({ frecuencia: 'semanal', diasSemana: [1], diaMes: 1, hasta: '2026-12-01' })),
    { frecuencia: 'semanal', dias_semana: [1], fecha_fin: '2026-12-01' },
  );
  assertEquals(
    JSON.parse(recurrenciaJson({ frecuencia: 'mensual', diasSemana: [], diaMes: 5, hasta: '2026-12-01' })),
    { frecuencia: 'mensual', dia_mes: 5, fecha_fin: '2026-12-01' },
  );
});

Deno.test('citas debajo: del profesional y solapando de verdad', () => {
  const rangos = rangosDeBloqueo(plan());
  const citas = [
    { id: 'dentro', inicio: local('2026-11-06', '10:30'), fin: local('2026-11-06', '10:45'), profesional_id: 'P1' },
    { id: 'borde', inicio: local('2026-11-06', '11:00'), fin: local('2026-11-06', '11:30'), profesional_id: 'P1' },
    { id: 'otro', inicio: local('2026-11-06', '10:30'), fin: local('2026-11-06', '10:45'), profesional_id: 'P2' },
    { id: 'pisa', inicio: local('2026-11-06', '09:30'), fin: local('2026-11-06', '10:15'), profesional_id: 'P1' },
  ];
  assertEquals(citasBajoBloqueo(citas, rangos, ['P1']).map((c) => c.id), ['dentro', 'pisa']);
});

Deno.test('sumarHora no se pasa de medianoche', () => {
  assertEquals(sumarHora('10:30', 45), '11:15');
  assertEquals(sumarHora('23:30', 120), '23:59');
});

Deno.test('errores de plan que el usuario puede corregir', () => {
  assertEquals(errorDePlan(plan(), []), 'Elige al menos un profesional.');
  assertEquals(errorDePlan(plan({ horaFin: '09:00' }), ['P1']), 'La hora de fin tiene que ser posterior a la de inicio.');
  assertEquals(errorDePlan(plan({ hasta: '2026-11-01' }), ['P1']), 'La fecha de fin no puede ser anterior a la de inicio.');
  assertEquals(
    errorDePlan(plan({ repeticion: { frecuencia: 'semanal', diasSemana: [], diaMes: 1, hasta: '2026-12-01' } }), ['P1']),
    'Elige al menos un día de la semana.',
  );
  assertEquals(errorDePlan(plan(), ['P1']), null);
  assertEquals(errorDePlan(plan({ todoElDia: true, horaFin: '09:00' }), ['P1']), null);
});
