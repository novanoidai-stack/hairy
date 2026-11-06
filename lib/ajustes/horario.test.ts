// Ejecutar: deno test --allow-read --allow-env --sloppy-imports --no-check lib/ajustes/horario.test.ts
import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { minutosAbiertoDelDia, normalizarHora, problemaDelDia, resumenHorario, type DiaHorario } from './horario.ts';

const dia = (cambios: Partial<DiaHorario> = {}): DiaHorario => ({
  abierto: true, apertura: '09:00', cierre: '20:00', pausa_inicio: '', pausa_fin: '', ...cambios,
});

Deno.test('normalizarHora entiende como escribe la gente', () => {
  assertEquals(normalizarHora('9'), '09:00');
  assertEquals(normalizarHora('930'), '09:30');
  assertEquals(normalizarHora('0930'), '09:30');
  assertEquals(normalizarHora('9:30'), '09:30');
  assertEquals(normalizarHora('9.30'), '09:30');
  assertEquals(normalizarHora('21h30'), '21:30');
  assertEquals(normalizarHora('9:5'), '09:05');
  assertEquals(normalizarHora('  18:00 '), '18:00');
});

Deno.test('normalizarHora distingue vacio de invalido', () => {
  assertEquals(normalizarHora(''), '');
  assertEquals(normalizarHora('24:00'), null);
  assertEquals(normalizarHora('12:60'), null);
  assertEquals(normalizarHora('abc'), null);
});

Deno.test('un dia cerrado nunca tiene problema, aunque sus horas sean raras', () => {
  assertEquals(problemaDelDia(dia({ abierto: false, apertura: '', cierre: '' })), null);
});

Deno.test('problemaDelDia caza lo que romperia la agenda', () => {
  assertEquals(problemaDelDia(dia()), null);
  assertEquals(problemaDelDia(dia({ cierre: '' })), 'Pon la hora de apertura y la de cierre.');
  assertEquals(problemaDelDia(dia({ cierre: '08:00' })), 'La hora de cierre tiene que ser posterior a la de apertura.');
  assertEquals(problemaDelDia(dia({ cierre: '09:00' })), 'La hora de cierre tiene que ser posterior a la de apertura.');
  assertEquals(problemaDelDia(dia({ pausa_inicio: '14:00' })), 'Completa las dos horas del cierre de mediodía, o bórralas.');
  assertEquals(problemaDelDia(dia({ pausa_inicio: '16:00', pausa_fin: '14:00' })), 'El cierre de mediodía tiene que acabar después de empezar.');
  assertEquals(problemaDelDia(dia({ pausa_inicio: '19:00', pausa_fin: '21:00' })), 'El cierre de mediodía tiene que quedar dentro del horario.');
});

Deno.test('acepta las horas tal como llegan de la BD, con segundos', () => {
  assertEquals(problemaDelDia(dia({ apertura: '09:00:00', cierre: '20:00:00' })), null);
});

Deno.test('minutosAbiertoDelDia descuenta el cierre de mediodia y no cuenta un dia roto', () => {
  assertEquals(minutosAbiertoDelDia(dia()), 660);
  assertEquals(minutosAbiertoDelDia(dia({ pausa_inicio: '14:00', pausa_fin: '16:00' })), 540);
  assertEquals(minutosAbiertoDelDia(dia({ abierto: false })), 0);
  assertEquals(minutosAbiertoDelDia(dia({ cierre: '08:00' })), 0);
});

Deno.test('resumenHorario dice dias y horas, con coma decimal', () => {
  const semana: Record<number, DiaHorario> = {
    0: dia(), 1: dia(), 2: dia({ abierto: false }), 3: dia({ abierto: false }),
    4: dia({ abierto: false }), 5: dia({ apertura: '09:00', cierre: '13:30' }), 6: dia({ abierto: false }),
  };
  assertEquals(resumenHorario(semana), 'Abre 3 días, 26,5 h a la semana');
  assertEquals(resumenHorario({ 0: dia({ cierre: '10:00' }) }), 'Abre 1 día, 1 h a la semana');
  assertEquals(resumenHorario({ 0: dia({ abierto: false }) }), 'Cerrado toda la semana');
});
