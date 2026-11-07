import { assertEquals } from 'jsr:@std/assert';
import {
  aFranjasProfesional, aNegocioHorarios, alternarDia, celdasDe, desdeNegocioHorarios, diaCerrado, diaDesdeCeldas,
  filasDe, pintar, RANGO_BASE, rangoDe, resumenSemana, semanaPorDefecto,
} from './horario';
import type { SemanaHorario } from './tipos';

const fila = (hora: number) => (hora * 60 - RANGO_BASE.desde) / 30;

Deno.test('los dias del salon y los de los profesionales no se confunden', () => {
  // Abierto solo el lunes (0 en negocio_horarios) tiene que ser 1 en horarios_profesional,
  // que es lo que compara disponibilidad_publica con extract(dow).
  const semana: SemanaHorario = Array.from({ length: 7 }, () => diaCerrado());
  semana[0] = { abierto: true, apertura: '09:00', cierre: '20:00', pausaInicio: null, pausaFin: null };
  assertEquals(aNegocioHorarios(semana)[0].dia_semana, 0);
  assertEquals(aFranjasProfesional(semana), [{ dia_semana: 1, turno: 1, hora_inicio: '09:00', hora_fin: '20:00' }]);
});

Deno.test('el domingo del salon es el 0 de los profesionales', () => {
  const semana: SemanaHorario = Array.from({ length: 7 }, () => diaCerrado());
  semana[6] = { abierto: true, apertura: '10:00', cierre: '14:00', pausaInicio: null, pausaFin: null };
  assertEquals(aFranjasProfesional(semana)[0].dia_semana, 0);
});

Deno.test('una jornada partida son dos turnos: a la hora de comer no se ofrece hueco', () => {
  const semana: SemanaHorario = Array.from({ length: 7 }, () => diaCerrado());
  semana[1] = { abierto: true, apertura: '09:30', cierre: '20:00', pausaInicio: '14:00', pausaFin: '16:00' };
  assertEquals(aFranjasProfesional(semana), [
    { dia_semana: 2, turno: 1, hora_inicio: '09:30', hora_fin: '14:00' },
    { dia_semana: 2, turno: 2, hora_inicio: '16:00', hora_fin: '20:00' },
  ]);
});

Deno.test('un dia cerrado no deja horas colgando', () => {
  const filas = aNegocioHorarios(semanaPorDefecto());
  assertEquals(filas[6], { dia_semana: 6, abierto: false, apertura: null, cierre: null, pausa_inicio: null, pausa_fin: null });
});

Deno.test('de ida y vuelta entre dia y celdas no se pierde nada', () => {
  const d = { abierto: true, apertura: '09:30', cierre: '20:00', pausaInicio: '14:00', pausaFin: '16:00' };
  assertEquals(diaDesdeCeldas(celdasDe(d, RANGO_BASE), RANGO_BASE), d);
  assertEquals(diaDesdeCeldas(celdasDe(diaCerrado(), RANGO_BASE), RANGO_BASE), diaCerrado());
});

Deno.test('tres tramos: manda el hueco mas largo y el otro se rellena', () => {
  const c = new Array(filasDe(RANGO_BASE)).fill(false);
  for (let i = fila(9); i < fila(11); i++) c[i] = true;
  for (let i = fila(12); i < fila(14); i++) c[i] = true;
  for (let i = fila(17); i < fila(20); i++) c[i] = true;
  assertEquals(diaDesdeCeldas(c, RANGO_BASE), {
    abierto: true, apertura: '09:00', cierre: '20:00', pausaInicio: '14:00', pausaFin: '17:00',
  });
});

Deno.test('un arrastre pinta varios dias de golpe', () => {
  const vacia: SemanaHorario = Array.from({ length: 7 }, () => diaCerrado());
  const s = pintar(vacia, { dia: 0, fila: fila(9) }, { dia: 4, fila: fila(20) - 1 }, true, RANGO_BASE);
  for (let d = 0; d < 5; d++) assertEquals([s[d].apertura, s[d].cierre], ['09:00', '20:00']);
  assertEquals(s[5].abierto, false);
});

Deno.test('borrar la comida de toda la semana es otro arrastre', () => {
  const s = pintar(semanaPorDefecto(), { dia: 0, fila: fila(14) }, { dia: 4, fila: fila(16) - 1 }, false, RANGO_BASE);
  assertEquals([s[2].pausaInicio, s[2].pausaFin], ['14:00', '16:00']);
  assertEquals(s[5].pausaInicio, null, 'el sabado queda fuera del rectangulo');
});

Deno.test('el arrastre hacia atras vale igual que hacia delante', () => {
  const vacia: SemanaHorario = Array.from({ length: 7 }, () => diaCerrado());
  const s = pintar(vacia, { dia: 4, fila: fila(20) - 1 }, { dia: 0, fila: fila(9) }, true, RANGO_BASE);
  assertEquals(s[0].apertura, '09:00');
  assertEquals(s[4].cierre, '20:00');
});

Deno.test('la rejilla crece para no borrar horas que ya existian', () => {
  const s = semanaPorDefecto();
  s[0] = { abierto: true, apertura: '06:30', cierre: '23:00', pausaInicio: null, pausaFin: null };
  assertEquals(rangoDe(s), { desde: 6 * 60, hasta: 23 * 60 });
  const r = rangoDe(s);
  assertEquals(diaDesdeCeldas(celdasDe(s[0], r), r).apertura, '06:30');
});

Deno.test('reabrir un dia copia el mas cercano', () => {
  const s = alternarDia(semanaPorDefecto(), 6);
  assertEquals(s[6].abierto, true);
  assertEquals(s[6].cierre, '14:00');
  assertEquals(alternarDia(s, 6)[6].abierto, false);
});

Deno.test('el resumen agrupa los dias iguales', () => {
  assertEquals(resumenSemana(semanaPorDefecto()), 'Lunes a viernes: 9:30 a 20:00 · Sábado: 9:00 a 14:00 · Domingo: cerrado');
});

Deno.test('lo que viene de la base se lee con el mismo convenio', () => {
  const s = desdeNegocioHorarios([
    { dia_semana: 0, abierto: true, apertura: '09:00:00', cierre: '20:00:00' },
    { dia_semana: 6, abierto: false, apertura: null, cierre: null },
  ]);
  assertEquals(s?.[0].apertura, '09:00');
  assertEquals(s?.[6].abierto, false);
  assertEquals(desdeNegocioHorarios([]), null);
});
