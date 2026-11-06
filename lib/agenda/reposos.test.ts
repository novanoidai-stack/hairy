import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  huecosLibresDeReposo,
  minutosRestantesReposo,
  repososDeCita,
  reposoEnMarcha,
  tramosDeCita,
} from './reposos.ts';
import { cita, fase, iso, tinte } from './fixturesAgenda.ts';

const tipos = (c: any) => tramosDeCita(c).map((t) => t.tipo);

Deno.test('cita sin reposo: un solo tramo', () => {
  assertEquals(tipos(cita('a', '10:00', '10:30')), ['activa']);
});

Deno.test('fin_espera a NULL: no se afirma que haya reposo, la cita ocupa entera', () => {
  const c = cita('a', '10:00', '12:00', { fin_activa: iso('10:30'), fin_espera: null });
  assertEquals(tipos(c), ['activa']);
});

Deno.test('tinte clasico: activa, reposo y activa', () => {
  assertEquals(tipos(tinte('a', '10:00', '10:30', '11:05', '11:30')), ['activa', 'reposo', 'activa']);
});

Deno.test('tinte que acaba en el reposo: sin tramo final vacio', () => {
  assertEquals(tipos(tinte('a', '10:00', '10:30', '11:05', '11:05')), ['activa', 'reposo']);
});

Deno.test('cita_fases manda sobre las marcas, y admite dos reposos', () => {
  const c = tinte('a', '10:00', '10:30', '11:00', '12:00', {
    cita_fases: [
      fase(1, 'activa', '10:00', '10:30'),
      fase(2, 'reposo', '10:30', '11:00'),
      fase(3, 'activa', '11:00', '11:15'),
      fase(4, 'reposo', '11:15', '11:35'),
      fase(5, 'activa', '11:35', '12:00'),
    ],
  });
  assertEquals(repososDeCita(c).length, 2);
});

Deno.test('transicion: ocupa al profesional, no es reposo', () => {
  const c = cita('a', '10:00', '11:00', {
    cita_fases: [fase(1, 'activa', '10:00', '10:30'), fase(2, 'transicion', '10:30', '11:00')],
  });
  assertEquals(tipos(c), ['activa', 'transicion']);
  assertEquals(repososDeCita(c).length, 0);
});

Deno.test('fases desfasadas tras mover: el reposo sigue a la tarjeta', () => {
  // Las marcas ya dicen 12:00 y las fases aun dicen 10:00: llegan despues por Realtime.
  const c = tinte('a', '12:00', '12:30', '13:00', '13:30', {
    cita_fases: [
      fase(1, 'activa', '10:00', '10:30'),
      fase(2, 'reposo', '10:30', '11:00'),
      fase(3, 'activa', '11:00', '11:30'),
    ],
  });
  const r = repososDeCita(c)[0];
  assertEquals(new Date(r.iniMs).toISOString(), iso('12:30'));
});

Deno.test('duracion cero: sin tramos, no revienta', () => {
  assertEquals(tramosDeCita(cita('a', '10:00', '10:00')), []);
});

Deno.test('huecos libres: dos citas en el mismo reposo dejan el resto libre', () => {
  const r = { iniMs: 0, finMs: 60 * 60000 };
  const libres = huecosLibresDeReposo(r, [
    [10 * 60000, 20 * 60000],
    [30 * 60000, 40 * 60000],
  ]);
  assertEquals(libres.map((l) => l.minutos), [10, 10, 20]);
});

Deno.test('huecos libres: por debajo de 5 minutos no se ofrece', () => {
  const r = { iniMs: 0, finMs: 34 * 60000 };
  assertEquals(huecosLibresDeReposo(r, [[3 * 60000, 31 * 60000]]), []);
});

Deno.test('huecos libres: una cita que se sale del reposo no deja hueco fantasma', () => {
  const r = { iniMs: 0, finMs: 30 * 60000 };
  assertEquals(huecosLibresDeReposo(r, [[10 * 60000, 50 * 60000]]).map((l) => l.minutos), [10]);
});

Deno.test('reloj de reposo: minutos restantes y pasado de tiempo', () => {
  const c = tinte('a', '10:00', '10:30', '11:00', '11:30', {
    cita_fases: [
      fase(1, 'activa', '10:00', '10:30'),
      fase(2, 'reposo', '10:30', '11:00', { iniciada_at: iso('10:32') }),
      fase(3, 'activa', '11:00', '11:30'),
    ],
  });
  const t = reposoEnMarcha(tramosDeCita(c));
  assertEquals(t?.tipo, 'reposo');
  assertEquals(minutosRestantesReposo(t as any, new Date(iso('10:42')).getTime()), 20);
  assertEquals(minutosRestantesReposo(t as any, new Date(iso('11:12')).getTime()), -10);
});
