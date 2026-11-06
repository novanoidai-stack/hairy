import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { clientaDentroPorCadena, estadoLlegada } from './llegada.ts';
import { cita, iso } from './fixturesAgenda.ts';

const cfg = { retrasoGraceMin: 10, noShowGraceMin: 15, contadorRetraso: true };
const a = (h: string) => new Date(iso(h)).getTime();
const llega = (c: any, h: string, extra: any = cfg, opts?: any) => estadoLlegada(c, a(h), extra, opts);

const fases = (iniciada?: string) => [
  { id: 'f', orden: 1, tipo: 'activa', inicio: iso('10:00'), fin: iso('11:00'), iniciada_at: iniciada ? iso(iniciada) : null },
];

Deno.test('antes de la hora y dentro de la gracia: a tiempo', () => {
  assertEquals(llega(cita('a', '10:00', '11:00'), '09:50').estado, 'a_tiempo');
  assertEquals(llega(cita('a', '10:00', '11:00'), '10:09').estado, 'a_tiempo');
});

Deno.test('pasada la gracia: tarde, con los minutos', () => {
  const l = llega(cita('a', '10:00', '11:00'), '10:12');
  assertEquals([l.estado, l.minutos, l.texto], ['tarde', 12, 'Va tarde 12 min']);
});

Deno.test('justo en el limite ya cuenta', () => {
  assertEquals(llega(cita('a', '10:00', '11:00'), '10:10').estado, 'tarde');
  assertEquals(llega(cita('a', '10:00', '11:00'), '10:15').estado, 'quiza_no_vino');
});

Deno.test('contadorRetraso apagado: se dice que va tarde sin los minutos', () => {
  const l = llega(cita('a', '10:00', '11:00'), '10:12', { ...cfg, contadorRetraso: false });
  assertEquals([l.estado, l.texto], ['tarde', 'Va tarde']);
});

Deno.test('pasado noShowGrace se pregunta', () => {
  const l = llega(cita('a', '10:00', '11:00'), '10:20');
  assertEquals([l.estado, l.texto], ['quiza_no_vino', '¿No vino?']);
});

Deno.test('con gracia de no-show menor que la de retraso gana la pregunta', () => {
  assertEquals(llega(cita('a', '10:00', '11:00'), '10:06', { ...cfg, noShowGraceMin: 5 }).estado, 'quiza_no_vino');
});

Deno.test('con check-in nunca va tarde', () => {
  assertEquals(llega(cita('a', '10:00', '11:00', { cita_fases: fases('10:01') }), '10:30').estado, 'a_tiempo');
});

Deno.test('una fase sin marcar no es un check-in', () => {
  assertEquals(llega(cita('a', '10:00', '11:00', { cita_fases: fases() }), '10:30').estado, 'quiza_no_vino');
});

Deno.test('acabada su hora ya no se espera a nadie', () => {
  assertEquals(llega(cita('a', '10:00', '11:00'), '11:00').estado, 'a_tiempo');
});

Deno.test('una reserva sin confirmar tambien puede ir tarde', () => {
  assertEquals(llega(cita('a', '10:00', '11:00', { estado: 'pendiente' }), '10:12').estado, 'tarde');
});

Deno.test('cerrada, cobrada, cancelada o no vino: nada que decir', () => {
  for (const estado of ['completada', 'cancelada', 'no_presentada']) {
    assertEquals(llega(cita('a', '10:00', '11:00', { estado }), '10:30').estado, 'a_tiempo');
  }
  assertEquals(llega(cita('a', '10:00', '11:00', { cobrada: true }), '10:30').estado, 'a_tiempo');
});

Deno.test('eslabon de una cadena con la clienta dentro: no va tarde', () => {
  assertEquals(llega(cita('a', '10:00', '11:00'), '10:30', cfg, { clientaDentro: true }).estado, 'a_tiempo');
});

Deno.test('clientaDentroPorCadena: el anterior empezado o terminado cuenta', () => {
  const primero = cita('a', '09:00', '10:00', { grupo_id: 'g', cliente_id: 'c', cita_fases: [{ id: 'x', orden: 1, tipo: 'activa', inicio: iso('09:00'), fin: iso('10:00'), iniciada_at: iso('09:01') }] });
  const segundo = cita('b', '10:00', '11:00', { grupo_id: 'g', cliente_id: 'c', orden_en_grupo: 1 });
  assertEquals(clientaDentroPorCadena(segundo, [primero, segundo]), true);
  const sinEmpezar = cita('a', '09:00', '10:00', { grupo_id: 'g', cliente_id: 'c' });
  assertEquals(clientaDentroPorCadena(segundo, [sinEmpezar, segundo]), false);
  const hecho = cita('a', '09:00', '10:00', { grupo_id: 'g', cliente_id: 'c', estado: 'completada' });
  assertEquals(clientaDentroPorCadena(segundo, [hecho, segundo]), true);
  assertEquals(clientaDentroPorCadena(cita('z', '10:00', '11:00'), [primero]), false);
});
