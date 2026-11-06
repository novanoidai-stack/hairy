import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  celdasDeMes,
  claveDia,
  diasDeSemana,
  duracionTexto,
  enDia,
  horaAMinutos,
  inicioSemana,
  letrasDeSemana,
  minutosAHora,
  minutosDelDia,
  minutosEnDia,
  moverPeriodo,
  rangoDelDia,
} from './tiempo.ts';
import { DIA, iso } from './fixturesAgenda.ts';

Deno.test('horaAMinutos lee HH:MM y HH:MM:SS', () => {
  assertEquals(horaAMinutos('09:30'), 570);
  assertEquals(horaAMinutos('20:00:00'), 1200);
  assertEquals(horaAMinutos(null), null);
  assertEquals(horaAMinutos(''), null);
});

Deno.test('minutosAHora rellena con ceros', () => {
  assertEquals(minutosAHora(570), '09:30');
  assertEquals(minutosAHora(0), '00:00');
});

Deno.test('cambio de hora: la rejilla pinta reloj de pared, no milisegundos desde medianoche', () => {
  // 25 oct 2026, Madrid: entre las 00:00 y las 10:00 hay 11 horas reales. Restar
  // ms desde la medianoche pondria la cita de las 10:00 a la altura de las 11:00.
  // En un huso sin cambio de hora el test vale igual: el resultado no depende de el.
  const otono = new Date(2026, 9, 25);
  const diezOtono = enDia(otono, 600);
  assertEquals(diezOtono.getHours(), 10);
  assertEquals(minutosDelDia(diezOtono), 600);
  assertEquals(minutosEnDia(diezOtono.toISOString(), otono), 600);

  // 29 mar 2026: entre las 00:00 y las 10:00 hay 9 horas reales.
  const primavera = new Date(2026, 2, 29);
  const diezPrimavera = enDia(primavera, 600);
  assertEquals(diezPrimavera.getHours(), 10);
  assertEquals(minutosEnDia(diezPrimavera, primavera), 600);
});

Deno.test('minutosEnDia: lo que cruza la medianoche se corta en el borde del dia', () => {
  const manana = new Date(DIA);
  manana.setDate(manana.getDate() + 1);
  manana.setHours(1, 0, 0, 0);
  assertEquals(minutosEnDia(manana, DIA), 1440);
  const ayer = new Date(DIA);
  ayer.setDate(ayer.getDate() - 1);
  assertEquals(minutosEnDia(ayer, DIA), 0);
});

Deno.test('rango: sale del horario real del salon, no de 9 y 20', () => {
  const r = rangoDelDia({ dia: DIA, horarioSalon: { abierto: true, apertura: '08:00', cierre: '22:00' } });
  assertEquals(r, { iniMin: 480, finMin: 1320 });
});

Deno.test('rango: redondea a la hora en punto hacia fuera', () => {
  const r = rangoDelDia({ dia: DIA, horarioSalon: { apertura: '09:30', cierre: '19:15' } });
  assertEquals(r, { iniMin: 540, finMin: 1200 });
});

Deno.test('rango: los turnos del equipo amplian el del salon', () => {
  const r = rangoDelDia({
    dia: DIA,
    horarioSalon: { apertura: '10:00', cierre: '18:00' },
    turnos: [{ hora_inicio: '08:30', hora_fin: '14:00' }],
  });
  assertEquals(r.iniMin, 480);
});

Deno.test('rango: una cita fuera de hora nunca se queda fuera de la rejilla', () => {
  const r = rangoDelDia({
    dia: DIA,
    horarioSalon: { apertura: '09:00', cierre: '20:00' },
    citas: [
      { inicio: iso('07:45'), fin: iso('08:30') },
      { inicio: iso('19:45'), fin: iso('21:20') },
    ],
  });
  assertEquals(r, { iniMin: 420, finMin: 1320 });
});

Deno.test('rango: dia cerrado sin citas cae al respaldo', () => {
  const r = rangoDelDia({ dia: DIA, horarioSalon: { abierto: false, apertura: '09:00', cierre: '20:00' } });
  assertEquals(r, { iniMin: 540, finMin: 1200 });
});

Deno.test('rango: nunca sale una rejilla sin altura', () => {
  const r = rangoDelDia({ dia: DIA, horarioSalon: { apertura: '10:00', cierre: '10:00' } });
  assertEquals(r.finMin > r.iniMin, true);
});

Deno.test('moverPeriodo: las flechas van de dia, de semana o de mes', () => {
  const base = new Date(2026, 10, 6);
  assertEquals(claveDia(moverPeriodo(base, 'day', 1)), '2026-11-07');
  assertEquals(claveDia(moverPeriodo(base, 'week', -1)), '2026-10-30');
  assertEquals(claveDia(moverPeriodo(base, 'month', 1)), '2026-12-06');
});

Deno.test('moverPeriodo: del 31 de enero a febrero no se desborda a marzo', () => {
  assertEquals(claveDia(moverPeriodo(new Date(2026, 0, 31), 'month', 1)), '2026-02-28');
});

Deno.test('la semana empieza en lunes, tambien si hoy es domingo', () => {
  assertEquals(claveDia(inicioSemana(new Date(2026, 10, 8))), '2026-11-02');
  assertEquals(claveDia(inicioSemana(new Date(2026, 10, 2))), '2026-11-02');
  assertEquals(diasDeSemana(new Date(2026, 10, 6)).length, 7);
});

Deno.test('showOutsideHours: las 24 horas', () => {
  const r = rangoDelDia({ dia: DIA, horarioSalon: { apertura: '09:00', cierre: '20:00' }, mostrarFueraDeHorario: true });
  assertEquals(r, { iniMin: 0, finMin: 1440 });
});

Deno.test('startOfWeek domingo: la semana y el mes empiezan en domingo', () => {
  assertEquals(claveDia(inicioSemana(new Date(2026, 10, 6), 0)), '2026-11-01');
  assertEquals(claveDia(inicioSemana(new Date(2026, 10, 1), 0)), '2026-11-01');
  assertEquals(celdasDeMes(2026, 10, 0)[0], 1); // 1 nov 2026 es domingo
  assertEquals(letrasDeSemana(0)[0], 'D');
  assertEquals(letrasDeSemana(1)[0], 'L');
});

Deno.test('celdasDeMes rellena hasta completar semanas', () => {
  const nov = celdasDeMes(2026, 10);
  assertEquals(nov.length % 7, 0);
  assertEquals(nov[6], 1); // 1 nov 2026 es domingo
  assertEquals(nov.filter((c) => c !== null).length, 30);
});

Deno.test('duracionTexto', () => {
  assertEquals(duracionTexto(45), '45 min');
  assertEquals(duracionTexto(60), '1 h');
  assertEquals(duracionTexto(90), '1 h 30 min');
});
