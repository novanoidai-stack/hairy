// Ejecutar: deno test --allow-read --allow-net --sloppy-imports --no-check lib/equipo/rendimiento.test.ts
import { assert, assertAlmostEquals, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  contraQue, cruzarPeriodos, cuentaDe, detalleFila, fmtHoras, fmtMetrica, leerEquipo, leerObjetivo, motivoCambio, notaComparacion, ordenar,
  progresoObjetivo, rangosComparables, serieAcumulada, textoOrden, variacionPct, type FilaRanking,
} from './rendimiento.ts';

const fila = (extra: Partial<FilaRanking> = {}): FilaRanking => ({
  id: 'a', nombre: 'Ana', horas: 0, citas_completadas: 0, ingresos_cents: 0, propinas_cents: 0, cobros_count: 0,
  reposo_total_min: 0, reposo_usado_min: 0, servicios_top: [], ...extra,
});

// El formato lleva espacio duro antes de € y %: aqui se compara lo que se lee.
const legible = (s: string | null | undefined) => s?.replace(/\u00a0/g, ' ') ?? s;

const ocho = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()];

// --- Rangos ------------------------------------------------------------------

Deno.test('un mes en curso se compara con los mismos dias del mes anterior, no con el mes entero', () => {
  const r = rangosComparables('mes', new Date(2026, 10, 6, 15, 30));
  assertEquals(ocho(r.actual.desde), [2026, 11, 1, 0, 0]);
  assertEquals(ocho(r.actual.hasta), [2026, 11, 6, 15, 30]);
  assertEquals(ocho(r.anterior.desde), [2026, 10, 1, 0, 0]);
  assertEquals(ocho(r.anterior.hasta), [2026, 10, 6, 15, 30]);
  assertEquals(ocho(r.anteriorCompleto.hasta), [2026, 11, 1, 0, 0]);
});

Deno.test('si el mes pasado ya habia acabado a estas alturas, cuenta entero', () => {
  const r = rangosComparables('mes', new Date(2026, 2, 31, 12, 0));
  assertEquals(ocho(r.anterior.desde), [2026, 2, 1, 0, 0]);
  assertEquals(ocho(r.anterior.hasta), [2026, 3, 1, 0, 0]);
});

Deno.test('el ultimo dia que existe en los dos meses sigue comparando hasta la misma hora', () => {
  const r = rangosComparables('mes', new Date(2026, 2, 28, 12, 0));
  assertEquals(ocho(r.anterior.hasta), [2026, 2, 28, 12, 0]);
});

Deno.test('enero se compara con diciembre del ano anterior', () => {
  const r = rangosComparables('mes', new Date(2027, 0, 10, 9, 0));
  assertEquals(ocho(r.anterior.desde), [2026, 12, 1, 0, 0]);
  assertEquals(ocho(r.anterior.hasta), [2026, 12, 10, 9, 0]);
});

Deno.test('hoy se compara con el mismo dia de la semana pasada a la misma hora', () => {
  const r = rangosComparables('hoy', new Date(2026, 10, 6, 12, 0));
  assertEquals(ocho(r.actual.desde), [2026, 11, 6, 0, 0]);
  assertEquals(ocho(r.anterior.desde), [2026, 10, 30, 0, 0]);
  assertEquals(ocho(r.anterior.hasta), [2026, 10, 30, 12, 0]);
});

Deno.test('la semana empieza en lunes aunque hoy sea domingo', () => {
  const r = rangosComparables('semana', new Date(2026, 10, 8, 18, 0));
  assertEquals(ocho(r.actual.desde), [2026, 11, 2, 0, 0]);
  assertEquals(ocho(r.anterior.desde), [2026, 10, 26, 0, 0]);
  assertEquals(ocho(r.anterior.hasta), [2026, 11, 1, 18, 0]);
  assertEquals(ocho(r.anteriorCompleto.hasta), [2026, 11, 2, 0, 0]);
});

Deno.test('el cambio de hora no descoloca la semana anterior', () => {
  // El 25 de octubre de 2026 se atrasa la hora en Espana: la hora del reloj se conserva.
  const r = rangosComparables('semana', new Date(2026, 9, 28, 10, 0));
  assertEquals(ocho(r.anterior.hasta), [2026, 10, 21, 10, 0]);
});

Deno.test('la frase de comparacion nombra el dia', () => {
  assertEquals(contraQue('hoy', new Date(2026, 10, 6)), 'que el viernes pasado a esta hora');
  assertEquals(contraQue('mes'), 'que el mes pasado a estas alturas');
  assertEquals(notaComparacion('hoy', new Date(2026, 10, 6)), 'Contra el viernes pasado');
  assertEquals(notaComparacion('semana'), 'Contra la semana pasada');
});

// --- Cuentas -----------------------------------------------------------------

Deno.test('lo generado es lo cobrado sin la propina', () => {
  const c = cuentaDe(fila({ ingresos_cents: 12000, propinas_cents: 2000, cobros_count: 4 }));
  assertEquals(c.ingresosCents, 10000);
  assertEquals(c.propinasCents, 2000);
  assertEquals(c.ticketCents, 2500);
});

Deno.test('sin cobros no hay ticket y sin horas no hay euros por hora', () => {
  const c = cuentaDe(fila({ citas_completadas: 3 }));
  assertEquals(c.ticketCents, null);
  assertEquals(c.euroHoraCents, null);
  assertEquals(c.reposoPct, null);
});

Deno.test('un fichaje de cinco minutos no da un euro por hora disparatado', () => {
  assertEquals(cuentaDe(fila({ ingresos_cents: 30000, horas: 0.08 })).euroHoraCents, null);
  assertEquals(cuentaDe(fila({ ingresos_cents: 30000, horas: 8 })).euroHoraCents, 3750);
});

Deno.test('el reposo aprovechado no pasa de 100', () => {
  assertEquals(cuentaDe(fila({ reposo_total_min: 60, reposo_usado_min: 90 })).reposoPct, 100);
  assertAlmostEquals(cuentaDe(fila({ reposo_total_min: 60, reposo_usado_min: 30 })).reposoPct ?? 0, 50, 0.001);
});

Deno.test('de cero a algo no es una variacion', () => {
  assertEquals(variacionPct(100, 0), null);
  assertEquals(variacionPct(100, null), null);
  assertEquals(variacionPct(120, 100), 20);
});

// --- Por que -----------------------------------------------------------------

Deno.test('dice si sube por cobros', () => {
  const antes = cuentaDe(fila({ ingresos_cents: 100000, cobros_count: 20 }));
  const ahora = cuentaDe(fila({ ingresos_cents: 140000, cobros_count: 28 }));
  assertEquals(motivoCambio(ahora, antes), 'Sube por 8 cobros más.');
});

Deno.test('dice si sube por el ticket', () => {
  const antes = cuentaDe(fila({ ingresos_cents: 100000, cobros_count: 20 }));
  const ahora = cuentaDe(fila({ ingresos_cents: 140000, cobros_count: 20 }));
  assertEquals(legible(motivoCambio(ahora, antes)), 'Sube por el ticket: 70 € frente a 50 €.');
});

Deno.test('dice si baja por cobros', () => {
  const antes = cuentaDe(fila({ ingresos_cents: 100000, cobros_count: 20 }));
  const ahora = cuentaDe(fila({ ingresos_cents: 50000, cobros_count: 10 }));
  assertEquals(motivoCambio(ahora, antes), 'Baja por 10 cobros menos.');
});

Deno.test('un cambio pequeno no se explica, y sin referencia tampoco', () => {
  const antes = cuentaDe(fila({ ingresos_cents: 100000, cobros_count: 20 }));
  const ahora = cuentaDe(fila({ ingresos_cents: 101000, cobros_count: 20 }));
  assertEquals(motivoCambio(ahora, antes), null);
  assertEquals(motivoCambio(ahora, null), null);
});

// --- Cruce -------------------------------------------------------------------

Deno.test('quien no tiene datos no se ensena, y se cuenta aparte', () => {
  const { personas, sinActividad } = cruzarPeriodos(
    [fila({ id: 'a', ingresos_cents: 1000, cobros_count: 1 }), fila({ id: 'b', nombre: 'Bea' })], [],
  );
  assertEquals(personas.map((p) => p.id), ['a']);
  assertEquals(sinActividad, 1);
});

Deno.test('una persona que solo ha fichado tambien cuenta', () => {
  assertEquals(cruzarPeriodos([fila({ horas: 8 })], []).personas.length, 1);
});

Deno.test('cruza con el periodo anterior por persona', () => {
  const { personas } = cruzarPeriodos(
    [fila({ ingresos_cents: 140000, cobros_count: 28 })], [fila({ ingresos_cents: 100000, cobros_count: 20 })],
  );
  assertEquals(personas[0].anterior?.ingresosCents, 100000);
  assertEquals(personas[0].motivo, 'Sube por 8 cobros más.');
});

Deno.test('quien no tiene el dato va al final, no arriba', () => {
  const { personas } = cruzarPeriodos([
    fila({ id: 'a', nombre: 'Ana', citas_completadas: 2 }),
    fila({ id: 'b', nombre: 'Bea', citas_completadas: 1, reposo_total_min: 100, reposo_usado_min: 10 }),
    fila({ id: 'c', nombre: 'Cris', citas_completadas: 1, reposo_total_min: 100, reposo_usado_min: 80 }),
  ], []);
  assertEquals(ordenar(personas, 'productivo').map((p) => p.id), ['c', 'b', 'a']);
  assertEquals(ordenar(personas, 'servicios')[0].id, 'a');
});

Deno.test('los textos solo dicen lo que se ha podido calcular', () => {
  const sinHoras = cuentaDe(fila({ citas_completadas: 1, ingresos_cents: 3000, cobros_count: 1 }));
  assertEquals(legible(detalleFila(sinHoras)), '1 cita · ticket 30 €');
  assertEquals(textoOrden(sinHoras, 'horas'), '—');
  assertEquals(legible(textoOrden(sinHoras, 'ingresos')), '30 €');
  assertEquals(textoOrden(cuentaDe(fila({ horas: 12.5 })), 'horas'), '12 h 30 min');
});

Deno.test('las horas se leen sin decimales', () => {
  assertEquals(fmtHoras(0.5), '30 min');
  assertEquals(fmtHoras(8), '8 h');
  assertEquals(fmtHoras(7.999), '8 h');
});

// --- Lectura -----------------------------------------------------------------

const ahora = new Date(2026, 10, 6, 12, 0);

Deno.test('sin dinero no hay lectura', () => {
  assertEquals(leerEquipo(cruzarPeriodos([fila({ horas: 8 })], []).personas, 'mes', ahora), null);
});

Deno.test('compara con el periodo anterior si lo hay', () => {
  const { personas } = cruzarPeriodos(
    [fila({ ingresos_cents: 112000, cobros_count: 20 })], [fila({ ingresos_cents: 100000, cobros_count: 20 })],
  );
  assertEquals(legible(leerEquipo(personas, 'mes', ahora)?.titular), 'Este mes el equipo lleva 1.120 €, un 12 % más que el mes pasado a estas alturas.');
});

Deno.test('sin periodo anterior no se inventa la comparacion', () => {
  const { personas } = cruzarPeriodos([fila({ ingresos_cents: 112000, cobros_count: 20 })], []);
  assertEquals(legible(leerEquipo(personas, 'semana', ahora)?.titular), 'Esta semana el equipo lleva 1.120 €.');
});

Deno.test('dice quien va delante y por que', () => {
  const { personas } = cruzarPeriodos([
    fila({ id: 'a', nombre: 'Ana', ingresos_cents: 100000, cobros_count: 10, citas_completadas: 10 }),
    fila({ id: 'b', nombre: 'Bea', ingresos_cents: 50000, cobros_count: 10, citas_completadas: 10 }),
  ], []);
  assertEquals(legible(leerEquipo(personas, 'mes', ahora)?.detalle), 'Ana va delante con 1.000 €, por el ticket: 100 € frente a 75 € de media.');
});

Deno.test('sin ticket por encima de la media, va delante por citas', () => {
  const { personas } = cruzarPeriodos([
    fila({ id: 'a', nombre: 'Ana', ingresos_cents: 100000, cobros_count: 20, citas_completadas: 20 }),
    fila({ id: 'b', nombre: 'Bea', ingresos_cents: 50000, cobros_count: 10, citas_completadas: 10 }),
  ], []);
  assertEquals(legible(leerEquipo(personas, 'mes', ahora)?.detalle), 'Ana va delante con 1.000 €, con 20 citas.');
});

Deno.test('por hora solo se compara si hay al menos dos con horas fichadas', () => {
  const dos = cruzarPeriodos([
    fila({ id: 'a', nombre: 'Ana', ingresos_cents: 100000, cobros_count: 20, citas_completadas: 20, horas: 80 }),
    fila({ id: 'b', nombre: 'Bea', ingresos_cents: 60000, cobros_count: 10, citas_completadas: 10, horas: 20 }),
  ], []).personas;
  assert(legible(leerEquipo(dos, 'mes', ahora)?.detalle)?.includes('Por hora fichada rinde más Bea: 30 €.'));
  const una = cruzarPeriodos([
    fila({ id: 'a', nombre: 'Ana', ingresos_cents: 100000, cobros_count: 20, citas_completadas: 20 }),
    fila({ id: 'b', nombre: 'Bea', ingresos_cents: 60000, cobros_count: 10, citas_completadas: 10, horas: 20 }),
  ], []).personas;
  assert(!leerEquipo(una, 'mes', ahora)?.detalle?.includes('Por hora'));
});

// --- Serie -------------------------------------------------------------------

const cobro = (y: number, m: number, d: number, total: number, propina = 0) =>
  ({ cobrado_at: new Date(y, m, d, 12).toISOString(), total_cents: total, propina_cents: propina });

Deno.test('la serie acumula y se corta en hoy; la referencia sigue', () => {
  const ref = new Date(2026, 10, 3, 12);
  const rangos = rangosComparables('mes', ref);
  const serie = serieAcumulada(
    [cobro(2026, 9, 1, 1000), cobro(2026, 9, 20, 500), cobro(2026, 10, 1, 2000, 100), cobro(2026, 10, 3, 1000)],
    rangos, 'mes', ref,
  );
  assertEquals(serie.length, 30);
  assertEquals(serie[0].valor, 19);
  assertEquals(serie[2].valor, 29);
  assertEquals(serie[3].valor, null);
  assertEquals(serie[0].referencia, 10);
  assertEquals(serie[19].referencia, 15);
  assertEquals(serie[29].referencia, 15);
  assertEquals(serie[0].eje, '1');
  assertEquals(serie[1].eje, '');
  assertEquals(serie[7].eje, '8');
});

Deno.test('la referencia se acaba donde se acabo el mes pasado', () => {
  const ref = new Date(2026, 2, 10, 12);
  const serie = serieAcumulada([], rangosComparables('mes', ref), 'mes', ref);
  assertEquals(serie.length, 31);
  assertEquals(serie[27].referencia, 0);
  assertEquals(serie[28].referencia, null);
});

Deno.test('la semana tiene siete puntos con su letra', () => {
  const ref = new Date(2026, 10, 4, 12);
  const serie = serieAcumulada([], rangosComparables('semana', ref), 'semana', ref);
  assertEquals(serie.map((p) => p.eje), ['L', 'M', 'X', 'J', 'V', 'S', 'D']);
  assertEquals(serie[2].valor, 0);
  assertEquals(serie[3].valor, null);
});

Deno.test('hoy no tiene serie: un punto no es una grafica', () => {
  const ref = new Date(2026, 10, 4, 12);
  assertEquals(serieAcumulada([], rangosComparables('hoy', ref), 'hoy', ref), []);
});

// --- Objetivos ---------------------------------------------------------------

Deno.test('cada metrica se escribe a su manera', () => {
  assertEquals(legible(fmtMetrica('ingresos', 3000)), '3.000 €');
  assertEquals(fmtMetrica('horas', 160.5), '160,5 h');
  assertEquals(legible(fmtMetrica('productivo', 70)), '70 %');
  assertEquals(fmtMetrica('servicios', 80), '80');
});

Deno.test('el objetivo admite coma y rechaza lo que no sirve', () => {
  assertEquals(leerObjetivo('160,5'), 160.5);
  assertEquals(leerObjetivo(' 80 '), 80);
  assertEquals(leerObjetivo('0'), null);
  assertEquals(leerObjetivo('mucho'), null);
  assertEquals(leerObjetivo(''), null);
});

Deno.test('el progreso se queda en 100 y sin objetivo es 0', () => {
  assertEquals(progresoObjetivo(150, 100), 100);
  assertEquals(progresoObjetivo(50, 100), 50);
  assertEquals(progresoObjetivo(50, 0), 0);
});
