import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  ajustarAlReposo,
  candidataDe,
  choqueDeCadena,
  colocarEn,
  decidirSuelta,
  moverCadena,
  payloadDe,
  rompeOrdenDeCadena,
} from './soltar.ts';
import { franjasDeProfesional, type Franja } from './franjas.ts';
import { cita, DIA, fase, iso, tinte } from './fixturesAgenda.ts';

const ms = (h: string) => new Date(iso(h)).getTime();

function suelta(c: any, hora: string, otras: any[], extra: Partial<any> = {}) {
  return decidirSuelta({
    cita: c,
    profesionalId: extra.profesionalId ?? 'p1',
    inicioMs: ms(hora),
    dia: DIA,
    citas: [c, ...otras],
    franjas: extra.franjas ?? ([] as Franja[]),
    aperturaMs: ms('09:00'),
    cierreMs: ms('20:00'),
    solapamiento: extra.solapamiento ?? 'reposo',
  });
}

Deno.test('soltar donde estaba no hace nada', () => {
  const c = cita('a', '10:00', '10:30');
  assertEquals(suelta(c, '10:00', []).tipo, 'sin_cambio');
});

Deno.test('mismo sitio en otro profesional si es un cambio', () => {
  const c = cita('a', '10:00', '10:30');
  assertEquals(suelta(c, '10:00', [], { profesionalId: 'p2' }).tipo, 'ok');
});

Deno.test('hueco libre: ok, y el payload conserva las fases', () => {
  const c = tinte('a', '10:00', '10:30', '11:00', '11:30');
  const d = suelta(c, '14:00', []);
  assertEquals(d.tipo, 'ok');
  if (d.tipo !== 'ok') return;
  assertEquals(d.payload.inicio, iso('14:00'));
  assertEquals(d.payload.fin_activa, iso('14:30'));
  assertEquals(d.payload.fin_espera, iso('15:00'));
  assertEquals(d.payload.fin, iso('15:30'));
});

Deno.test('sin marcas de fase: el payload las deja a null', () => {
  const d = suelta(cita('a', '10:00', '10:30'), '14:00', []);
  if (d.tipo !== 'ok') throw new Error(d.tipo);
  assertEquals(d.payload.fin_activa, null);
  assertEquals(d.payload.fin_espera, null);
});

Deno.test('soltar encima de otra: propone el hueco valido mas cercano', () => {
  const d = suelta(cita('a', '09:00', '09:30'), '12:15', [cita('b', '12:00', '13:00')]);
  assertEquals(d.tipo, 'alternativa');
});

Deno.test('cerca del final de la anterior: se pega sin preguntar', () => {
  const d = suelta(cita('a', '09:00', '09:30'), '12:45', [cita('b', '12:00', '13:00')]);
  assertEquals(d.tipo, 'ok');
  if (d.tipo !== 'ok') return;
  assertEquals(d.ajustada, true);
  assertEquals(d.payload.inicio, iso('13:00'));
});

Deno.test('dia sin un solo hueco: rechazo con el motivo', () => {
  const llena = cita('b', '09:00', '20:00');
  const d = suelta(cita('a', '08:00', '08:30'), '12:00', [llena]);
  assertEquals(d.tipo, 'rechazo');
});

Deno.test('en el reposo de otra cita cabe: es justo lo que se quiere', () => {
  const host = tinte('h', '10:00', '10:30', '11:30', '12:00');
  const d = suelta(cita('a', '14:00', '14:30'), '10:35', [host]);
  assertEquals(d.tipo, 'ok');
  if (d.tipo === 'ok') assertEquals(d.enReposo, true);
});

Deno.test('dos citas en el mismo reposo: la segunda cabe si no pisa a la primera', () => {
  const host = tinte('h', '10:00', '10:30', '11:30', '12:00');
  const dentro = cita('x', '10:30', '10:50');
  assertEquals(suelta(cita('a', '14:00', '14:20'), '10:50', [host, dentro]).tipo, 'ok');
});

Deno.test('reposo: pasarse del reposo no se deja, y se dice cuanto', () => {
  const host = tinte('h', '10:00', '10:30', '11:00', '11:30');
  const d = suelta(cita('a', '14:00', '14:40'), '10:40', [host]);
  assertEquals(d.tipo, 'alternativa');
  if (d.tipo === 'alternativa') assertEquals(d.overflowMin, 20);
});

Deno.test('siempre: pasarse del reposo avisa cuanto y deja asumirlo', () => {
  const host = tinte('h', '10:00', '10:30', '11:00', '11:30');
  const d = suelta(cita('a', '14:00', '14:40'), '10:40', [host], { solapamiento: 'siempre' });
  assertEquals(d.tipo, 'aviso_reposo');
  if (d.tipo === 'aviso_reposo') {
    assertEquals(d.overflowMin, 20);
    assertEquals(d.hostId, 'h');
  }
});

Deno.test('siempre: pasarse del reposo Y pisar a otra ya es un solape', () => {
  const host = tinte('h', '10:00', '10:30', '11:00', '11:30');
  const otra = cita('z', '11:00', '12:00', { profesional_id: 'p1' });
  const d = suelta(cita('a', '14:00', '14:40'), '10:40', [host, otra], { solapamiento: 'siempre' });
  assertEquals(d.tipo, 'aviso_solape');
});

Deno.test('siempre: encima de otra se puede forzar, y ofrece el hueco cercano', () => {
  const d = suelta(cita('a', '09:00', '09:30'), '12:15', [cita('b', '12:00', '13:00')], { solapamiento: 'siempre' });
  assertEquals(d.tipo, 'aviso_solape');
  if (d.tipo === 'aviso_solape') {
    assertEquals(d.conId, 'b');
    assert(d.alternativa !== null);
    assertEquals(d.payload.inicio, iso('12:15'));
  }
});

Deno.test('reposo: encima de otra no se puede forzar', () => {
  const d = suelta(cita('a', '09:00', '09:30'), '12:15', [cita('b', '12:00', '13:00')]);
  assert(d.tipo !== 'aviso_solape');
});

Deno.test('nunca: dentro de un reposo no se puede', () => {
  const host = tinte('h', '10:00', '10:30', '11:30', '12:00');
  const d = suelta(cita('a', '14:00', '14:30'), '10:35', [host], { solapamiento: 'nunca' });
  assert(d.tipo === 'alternativa' || d.tipo === 'rechazo');
});

Deno.test('nunca: la alternativa tampoco cae dentro de un reposo', () => {
  const host = tinte('h', '10:00', '10:30', '11:30', '12:00');
  const d = suelta(cita('a', '14:00', '14:30'), '10:35', [host], { solapamiento: 'nunca' });
  if (d.tipo !== 'alternativa') throw new Error(d.tipo);
  const inicio = d.col.inicioMs;
  assert(inicio >= ms('12:00') || d.col.finMs <= ms('10:00'));
});

Deno.test('nunca: una cita con reposo tampoco admite a nadie en el suyo al moverse', () => {
  const movida = tinte('t', '09:00', '09:30', '10:30', '11:00');
  const d = suelta(movida, '14:00', [cita('o', '14:40', '15:00')], { solapamiento: 'nunca' });
  assert(d.tipo === 'alternativa' || d.tipo === 'rechazo');
  assertEquals(suelta(movida, '14:00', [cita('o', '14:40', '15:00')]).tipo, 'ok');
});

Deno.test('nunca: el ajuste de reposo no recoloca nada', () => {
  const host = tinte('h', '10:00', '10:30', '11:00', '11:30');
  const a = cita('a', '14:00', '14:20');
  assertEquals(ajustarAlReposo(a, ms('10:50'), [a, host], 'p1', 'nunca'), ms('10:50'));
});

Deno.test('una cancelada o un no-show no ocupan hueco', () => {
  const c = cita('a', '09:00', '09:30');
  assertEquals(suelta(c, '12:00', [cita('m', '12:00', '13:00', { estado: 'cancelada' })]).tipo, 'ok');
  assertEquals(suelta(c, '12:00', [cita('n', '12:00', '13:00', { estado: 'no_presentada' })]).tipo, 'ok');
});

Deno.test('una completada si ocupa: el trabajo se hizo', () => {
  const d = suelta(cita('a', '09:00', '09:30'), '12:15', [cita('c', '12:00', '13:00', { estado: 'completada' })]);
  assert(d.tipo !== 'ok');
});

Deno.test('citas de otro profesional no molestan', () => {
  const d = suelta(cita('a', '09:00', '09:30'), '12:00', [cita('b', '12:00', '13:00', { profesional_id: 'p2' })]);
  assertEquals(d.tipo, 'ok');
});

Deno.test('una cita con dos reposos deja libres los dos al moverla', () => {
  const dosReposos = tinte('t', '10:00', '10:30', '11:00', '12:00', {
    cita_fases: [
      fase(1, 'activa', '10:00', '10:30'),
      fase(2, 'reposo', '10:30', '11:00'),
      fase(3, 'activa', '11:00', '11:15'),
      fase(4, 'reposo', '11:15', '11:45'),
      fase(5, 'activa', '11:45', '12:00'),
    ],
  });
  // Movida a las 15:00, su segundo reposo es 16:15-16:45. La otra cita cae ahi.
  const d = suelta(dosReposos, '15:00', [cita('o', '16:20', '16:40')]);
  assertEquals(d.tipo, 'ok');
});

Deno.test('bloqueo en el tramo de trabajo: avisa y deja mover', () => {
  const franjas = franjasDeProfesional({
    dia: DIA,
    rango: { iniMin: 540, finMin: 1200 },
    profesionalId: 'p1',
    turnos: [],
    horarioSalon: null,
    cierre: null,
    bloqueos: [{ id: 'b', profesional_id: 'p1', tipo: 'descanso', inicio: iso('14:00'), fin: iso('15:00'), motivo: 'Comida' }],
  });
  const d = suelta(cita('a', '09:00', '09:30'), '14:15', [], { franjas });
  assertEquals(d.tipo, 'aviso_franja');
  if (d.tipo === 'aviso_franja') assertEquals(d.motivo, 'Comida');
});

Deno.test('bloqueo solo durante el reposo de la cita movida: no molesta', () => {
  const franjas = franjasDeProfesional({
    dia: DIA,
    rango: { iniMin: 540, finMin: 1200 },
    profesionalId: 'p1',
    turnos: [],
    horarioSalon: null,
    cierre: null,
    bloqueos: [{ id: 'b', profesional_id: 'p1', tipo: 'descanso', inicio: iso('14:40'), fin: iso('14:50') }],
  });
  const d = suelta(tinte('t', '09:00', '09:30', '10:00', '10:30'), '14:00', [], { franjas });
  assertEquals(d.tipo, 'ok');
});

Deno.test('bloqueo Y solape: manda el solape, no se puede forzar sin comprobar', () => {
  const franjas = franjasDeProfesional({
    dia: DIA,
    rango: { iniMin: 540, finMin: 1200 },
    profesionalId: 'p1',
    turnos: [],
    horarioSalon: null,
    cierre: null,
    bloqueos: [{ id: 'b', profesional_id: 'p1', tipo: 'descanso', inicio: iso('12:00'), fin: iso('13:00') }],
  });
  const d = suelta(cita('a', '09:00', '09:30'), '12:15', [cita('o', '12:00', '13:00')], { franjas });
  assert(d.tipo !== 'aviso_franja');
});

Deno.test('cruza el cierre: aviso con la hora, no rechazo', () => {
  const d = suelta(cita('a', '09:00', '10:00'), '19:30', []);
  assertEquals(d.tipo, 'aviso_franja');
  if (d.tipo === 'aviso_franja') assert(d.motivo.includes('20:30'));
});

Deno.test('ajustarAlReposo: la cita se recoloca para caber en el hueco', () => {
  const host = tinte('h', '10:00', '10:30', '11:00', '11:30');
  const a = cita('a', '14:00', '14:20');
  const citas = [a, host];
  // 10:50 + 20 min se pasaria de las 11:00: se adelanta a las 10:40.
  assertEquals(ajustarAlReposo(a, ms('10:50'), citas, 'p1'), ms('10:40'));
  // Fuera de reposo no se toca.
  assertEquals(ajustarAlReposo(a, ms('15:00'), citas, 'p1'), ms('15:00'));
});

Deno.test('ajustarAlReposo: si no cabe de ninguna forma se queda al inicio del hueco', () => {
  const host = tinte('h', '10:00', '10:30', '10:40', '11:30');
  const a = cita('a', '14:00', '14:30');
  assertEquals(ajustarAlReposo(a, ms('10:35'), [a, host], 'p1'), ms('10:35'));
});

Deno.test('candidataDe: igual que leera fasesDe de la fila guardada', () => {
  const c = cita('a', '10:00', '11:00');
  const cand = candidataDe(c, colocarEn(c, ms('12:00')));
  assertEquals(cand.finActiva.toISOString(), iso('13:00'));
  assertEquals(cand.finEspera.toISOString(), iso('13:00'));
});

Deno.test('payloadDe: cambia de profesional', () => {
  const c = cita('a', '10:00', '11:00');
  assertEquals(payloadDe(c, colocarEn(c, ms('12:00')), 'p9').profesional_id, 'p9');
});

Deno.test('cadena entre profesionales: moverla dejando el orden no la rompe', () => {
  const a = cita('a', '10:00', '11:00', { grupo_id: 'g', orden_en_grupo: 0, profesional_id: 'p1' });
  const b = cita('b', '11:00', '12:00', { grupo_id: 'g', orden_en_grupo: 1, profesional_id: 'p2' });
  assertEquals(rompeOrdenDeCadena(b, colocarEn(b, ms('11:30')), [a, b]), false);
});

Deno.test('cadena: un eslabon no puede empezar antes de que acabe el anterior', () => {
  const a = cita('a', '10:00', '11:00', { grupo_id: 'g', orden_en_grupo: 0 });
  const b = cita('b', '11:00', '12:00', { grupo_id: 'g', orden_en_grupo: 1, profesional_id: 'p2' });
  assertEquals(rompeOrdenDeCadena(b, colocarEn(b, ms('10:30')), [a, b]), true);
  assertEquals(rompeOrdenDeCadena(a, colocarEn(a, ms('10:30')), [a, b]), true);
});

Deno.test('cadena: se mueve entera el mismo desplazamiento', () => {
  const a = cita('a', '10:00', '11:00', { grupo_id: 'g', orden_en_grupo: 0 });
  const b = cita('b', '11:00', '12:00', { grupo_id: 'g', orden_en_grupo: 1, profesional_id: 'p2' });
  const m = moverCadena([a, b], 30 * 60000);
  assertEquals(m.map((x) => x.payload.inicio), [iso('10:30'), iso('11:30')]);
  assertEquals(m[1].payload.profesional_id, 'p2');
});

Deno.test('cadena: choca si un eslabon cae encima de otra cita, no de si misma', () => {
  const a = cita('a', '10:00', '11:00', { grupo_id: 'g', orden_en_grupo: 0 });
  const b = cita('b', '11:00', '12:00', { grupo_id: 'g', orden_en_grupo: 1 });
  const otra = cita('o', '12:15', '13:00');
  assertEquals(choqueDeCadena([a, b], 15 * 60000, [a, b, otra]), null);
  assertEquals(choqueDeCadena([a, b], 30 * 60000, [a, b, otra])?.id, 'o');
});
