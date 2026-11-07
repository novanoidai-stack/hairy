// Ejecutar: deno test --allow-read --allow-net --sloppy-imports lib/comisiones/equipo.test.ts
import { assert, assertAlmostEquals, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  compararEscenarios, dentroDelPeriodo, deLaPersona, etiquetaPeriodo, finExclusivo, importeCsv, leerAjustes, ordenarLineas,
  origenPct, periodoDe, periodoEnCurso, periodoVecino, simularEscenario, situacionDe, textoCsv,
  type CalculoComision, type LineaEquipo, type Liquidacion,
} from './equipo.ts';

const calculo = (extra: Partial<CalculoComision> = {}): CalculoComision => ({
  base_cents: 100000, porcentaje_aplicado: 30, comision_cents: 30000, comision_base: 'neto', incluir_addons: true,
  incluir_propinas: false, iva_pct: 21, ventas_cents: 121000, propinas_cents: 0, suplementos_cents: 0, num_cobros: 3, ...extra,
});
const linea = (extra: Partial<LineaEquipo> = {}): LineaEquipo => ({
  fichaId: 'a', nombre: 'Ana', foto: null, activo: true, autonomo: false, origenPct: 'ficha', calculo: calculo(), error: null, ...extra,
});

// --- Ajustes -----------------------------------------------------------------

Deno.test('sin configuracion del salon no hay porcentaje propio y se cierra por meses', () => {
  const a = leerAjustes(null);
  assertEquals(a.pctSalon, null);
  assertEquals(a.periodo, 'mensual');
});

Deno.test('un 0 % en Ajustes es un 0 %, no un dato que falta', () => {
  assertEquals(leerAjustes({ comisionBase: 0 }).pctSalon, 0);
});

Deno.test('se dice de donde sale cada porcentaje', () => {
  const salon = leerAjustes({ comisionBase: 25 });
  assertEquals(origenPct({ comision_pct: 12 }, salon), 'ficha');
  assertEquals(origenPct({ comision_pct: 0 }, salon), 'ficha');
  assertEquals(origenPct({ comision_pct: null }, salon), 'salon');
  assertEquals(origenPct({ comision_pct: null }, leerAjustes({})), 'defecto');
});

// --- Lista -------------------------------------------------------------------

Deno.test('quien se ha ido sale si tiene cobros: se le debe lo que hizo', () => {
  assertEquals(ordenarLineas([linea({ activo: false, calculo: calculo({ num_cobros: 0 }) })]).length, 0);
  assertEquals(ordenarLineas([linea({ activo: false })]).length, 1);
});

Deno.test('ordena por lo generado y deja al final a quien no tiene dato', () => {
  const r = ordenarLineas([
    linea({ fichaId: 'sin', calculo: null, error: 'No disponible' }),
    linea({ fichaId: 'poco', calculo: calculo({ comision_cents: 100 }) }),
    linea({ fichaId: 'mucho', calculo: calculo({ comision_cents: 900 }) }),
  ]);
  assertEquals(r.map((l) => l.fichaId), ['mucho', 'poco', 'sin']);
});

// --- Simulacion --------------------------------------------------------------

Deno.test('lo que hay hoy, pasado por el motor, da lo mismo que la formula de la base de datos', () => {
  const e = simularEscenario([linea()], { modelo: 'configurado' });
  assertAlmostEquals(e.lineas[0].comision, 300, 0.01);
  assertAlmostEquals(e.totales.baseSinIva, 1000, 0.01);
});

Deno.test('quien no tiene dato no entra en la simulacion: no se inventa', () => {
  const e = simularEscenario([linea(), linea({ fichaId: 'b', calculo: null })], { modelo: 'configurado' });
  assertEquals(e.lineas.length, 1);
});

Deno.test('el coste real lleva la cuota patronal, salvo en un autonomo', () => {
  assertAlmostEquals(simularEscenario([linea()], { modelo: 'configurado' }).lineas[0].costeEmpresa, 396.45, 0.01);
  assertAlmostEquals(simularEscenario([linea({ autonomo: true })], { modelo: 'configurado' }).lineas[0].costeEmpresa, 300, 0.01);
});

Deno.test('el margen descuenta el coste y los gastos, y suma lo que no comisiona', () => {
  const e = simularEscenario([linea()], { modelo: 'configurado' }, { gastosCents: 10000, noComisionableCents: 5000 });
  assertAlmostEquals(e.totales.margenSalon, 1000 + 50 - 396.45 - 100, 0.01);
  assertEquals(e.lineas[1].comision, 0);
});

Deno.test('sin sueldo fijo no se avisa del salario minimo: saltaria para todo el mundo', () => {
  assertEquals(simularEscenario([linea()], { modelo: 'configurado' }).lineas[0].avisos.length, 0);
});

Deno.test('simular un % unico ignora el de cada uno', () => {
  const e = simularEscenario([linea({ calculo: calculo({ porcentaje_aplicado: 10 }) })], { modelo: 'plano', pct: 40 });
  assertAlmostEquals(e.lineas[0].comision, 400, 0.01);
});

Deno.test('simular por tramos paga cada porcion a su tipo', () => {
  const e = simularEscenario([linea({ calculo: calculo({ base_cents: 300000 }) })], {
    modelo: 'tramos',
    tramos: [{ desde: 0, hasta: 2000, porcentaje: 25 }, { desde: 2000, hasta: null, porcentaje: 35 }],
  });
  assertAlmostEquals(e.lineas[0].comision, 500 + 350, 0.01);
});

Deno.test('comparar escenarios da el coste y los puntos de margen', () => {
  const actual = simularEscenario([linea()], { modelo: 'configurado' });
  const simulado = simularEscenario([linea()], { modelo: 'plano', pct: 35 });
  const d = compararEscenarios(actual, simulado);
  assertAlmostEquals(d.comision, 50, 0.01);
  assertAlmostEquals(d.coste, 66.08, 0.01);
  assert(d.puntosMargen < 0);
  assertEquals(d.igual, false);
  assertEquals(compararEscenarios(actual, actual).igual, true);
});

// --- Periodos ----------------------------------------------------------------

Deno.test('el mes va del dia 1 al ultimo, tambien en febrero', () => {
  const p = periodoDe(new Date(2028, 1, 10), 'mensual');
  assertEquals(p.desde.getDate(), 1);
  assertEquals(p.hasta.getDate(), 29);
  assertEquals(p.hasta.getHours(), 23);
});

Deno.test('la quincena corta el dia 15', () => {
  assertEquals(periodoDe(new Date(2026, 10, 15), 'quincenal').hasta.getDate(), 15);
  const segunda = periodoDe(new Date(2026, 10, 16), 'quincenal');
  assertEquals(segunda.desde.getDate(), 16);
  assertEquals(segunda.hasta.getDate(), 30);
});

Deno.test('la semana va de lunes a domingo, aunque hoy sea domingo', () => {
  const p = periodoDe(new Date(2026, 10, 8), 'semanal');
  assertEquals(p.desde.getDate(), 2);
  assertEquals(p.desde.getDay(), 1);
  assertEquals(p.hasta.getDate(), 8);
});

Deno.test('moverse entre periodos cruza meses y anos', () => {
  const enero = periodoDe(new Date(2027, 0, 5), 'mensual');
  assertEquals(periodoVecino(enero, -1).desde.getFullYear(), 2026);
  assertEquals(periodoVecino(enero, -1).desde.getMonth(), 11);
  const q2 = periodoDe(new Date(2026, 10, 20), 'quincenal');
  assertEquals(periodoVecino(q2, 1).desde.getMonth(), 11);
  assertEquals(periodoVecino(q2, -1).hasta.getDate(), 15);
});

Deno.test('el periodo en curso se distingue del cerrado', () => {
  const p = periodoDe(new Date(2026, 10, 6), 'mensual');
  assert(periodoEnCurso(p, new Date(2026, 10, 6)));
  assert(!periodoEnCurso(p, new Date(2026, 11, 1)));
});

Deno.test('las etiquetas se leen en castellano', () => {
  assertEquals(etiquetaPeriodo(periodoDe(new Date(2026, 10, 6), 'mensual')), 'Noviembre de 2026');
  assertEquals(etiquetaPeriodo(periodoDe(new Date(2026, 10, 6), 'quincenal')), '1–15 de noviembre');
  assertEquals(etiquetaPeriodo(periodoDe(new Date(2026, 10, 30), 'semanal')), '30 de noviembre – 6 de diciembre');
});

// --- Liquidaciones -----------------------------------------------------------

const liq = (importe: number, estado: Liquidacion['estado'], extra: Partial<Liquidacion> = {}): Liquidacion => ({
  id: crypto.randomUUID(), profesional_id: 'cuenta', profesional_nombre: 'Ana',
  periodo_inicio: new Date(2026, 10, 1).toISOString(), periodo_fin: new Date(2026, 10, 30, 23, 59, 59, 999).toISOString(),
  base_calculo_cents: 0, porcentaje_aplicado: 0, importe_comision_cents: importe, estado,
  created_at: new Date(2026, 11, 1).toISOString(), ...extra,
});

Deno.test('una liquidacion se reconoce por la ficha, tenga o no cuenta', () => {
  assert(deLaPersona(liq(0, 'pendiente', { ficha_id: 'f', profesional_id: null }), 'f'));
  assert(!deLaPersona(liq(0, 'pendiente', { ficha_id: 'otra' }), 'f'));
  assert(!deLaPersona(liq(0, 'pendiente'), 'f'));
});

Deno.test('solo cuentan las liquidaciones dentro del periodo, cierren como cierren', () => {
  const noviembre = periodoDe(new Date(2026, 10, 6), 'mensual');
  assert(dentroDelPeriodo(liq(0, 'pendiente'), noviembre));
  assert(dentroDelPeriodo(liq(0, 'pendiente', { periodo_fin: finExclusivo(noviembre).toISOString() }), noviembre));
  assert(!dentroDelPeriodo(liq(0, 'pendiente'), periodoDe(new Date(2026, 9, 6), 'mensual')));
});

Deno.test('sin liquidar se debe lo devengado', () => {
  const s = situacionDe(30000, []);
  assertEquals(s.estado, 'sin_cerrar');
  assertEquals(s.pendienteCents, 30000);
});

Deno.test('sin comision no hay nada que cerrar', () => {
  assertEquals(situacionDe(0, []).estado, 'nada');
});

Deno.test('liquidada y sin pagar se debe lo congelado, no lo recalculado', () => {
  const s = situacionDe(31000, [liq(30000, 'pendiente')]);
  assertEquals(s.estado, 'cerrada');
  assertEquals(s.pendienteCents, 30000);
  assertEquals(s.diferenciaCents, 1000);
});

Deno.test('pagada no se debe nada, y la diferencia avisa si hay cobros nuevos', () => {
  const s = situacionDe(31000, [liq(30000, 'pagada')]);
  assertEquals(s.estado, 'pagada');
  assertEquals(s.pendienteCents, 0);
  assertEquals(s.pagadoCents, 30000);
  assertEquals(s.diferenciaCents, 1000);
});

Deno.test('una liquidacion anulada no cuenta para nada', () => {
  const s = situacionDe(30000, [liq(30000, 'anulada')]);
  assertEquals(s.estado, 'sin_cerrar');
  assertEquals(s.liquidaciones.length, 0);
});

Deno.test('un centimo de redondeo no es una diferencia', () => {
  assertEquals(situacionDe(30001, [liq(30000, 'pendiente')]).diferenciaCents, 0);
});

// --- CSV ---------------------------------------------------------------------

Deno.test('el importe del CSV lleva coma decimal y sin simbolo', () => {
  assertEquals(importeCsv(123450), '1234,50');
});

Deno.test('el CSV separa con punto y coma, lleva BOM y escapa lo que hace falta', () => {
  const t = textoCsv(['A', 'B'], [['uno;dos', 'di "hola"']]);
  assertEquals(t, '﻿A;B\n"uno;dos";"di ""hola"""');
});
