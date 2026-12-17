import { assertEquals } from 'jsr:@std/assert@0.224.0';
import {
  accionesDelPeriodo, clientasEnRiesgo, conCobroDelLibro, descomponerIngresos, huecoMedioMin, mayoresCambios, medir, periodoDe,
  reposoAprovechado, reservasSolas, serieAcumulada, variacion, type CitaInforme, type CobroInforme, type Medidas,
} from './lecturaNegocio.ts';

const AHORA = new Date(2026, 10, 6, 12, 0, 0);

const cita = (over: Partial<CitaInforme>): CitaInforme => ({
  id: Math.random().toString(), inicio: new Date(2026, 10, 3, 10).toISOString(), fin: new Date(2026, 10, 3, 11).toISOString(),
  estado: 'completada', profesional_id: 'p1', servicio_id: 's1', cliente_id: 'c1', cobrada: true, ...over,
});
const cobro = (dia: number, cents: number, mes = 10, over: Partial<CobroInforme> = {}): CobroInforme => ({
  cobrado_at: new Date(2026, mes, dia, 10).toISOString(), total_cents: cents, propina_cents: 0, estado: 'completado', ...over,
});

Deno.test('periodoDe: un mes en curso se compara con el mismo tramo del anterior', () => {
  const p = periodoDe('mes', 0, AHORA);
  assertEquals(p.enCurso, true);
  assertEquals(p.visto.hasta.getTime(), AHORA.getTime());
  assertEquals(p.anterior.desde.getTime(), new Date(2026, 9, 1).getTime());
  assertEquals(p.anterior.hasta.getDate(), 6);
  assertEquals(p.anterior.hasta.getMonth(), 9);
});

Deno.test('periodoDe: un mes cerrado se compara con el anterior entero', () => {
  const p = periodoDe('mes', -1, AHORA);
  assertEquals(p.enCurso, false);
  assertEquals(p.completo.desde.getMonth(), 9);
  assertEquals(p.anterior.hasta.getDate(), 30);
  assertEquals(p.anterior.hasta.getMonth(), 8);
});

Deno.test('periodoDe: la semana empieza en lunes', () => {
  const p = periodoDe('semana', 0, AHORA);
  assertEquals(p.completo.desde.getDay(), 1);
  assertEquals(p.completo.desde.getDate(), 2);
  assertEquals(p.completo.hasta.getDate(), 8);
});

Deno.test('periodoDe: el 31 de marzo no se salta febrero', () => {
  const p = periodoDe('mes', 0, new Date(2026, 2, 31, 12));
  assertEquals(p.anteriorCompleto.desde.getMonth(), 1);
  assertEquals(p.anterior.hasta.getMonth(), 1);
});

Deno.test('periodoDe: trimestre y anio', () => {
  const t = periodoDe('trimestre', 0, AHORA);
  assertEquals(t.completo.desde.getMonth(), 9);
  assertEquals(t.anteriorCompleto.desde.getMonth(), 6);
  const a = periodoDe('anio', -1, AHORA);
  assertEquals(a.completo.desde.getFullYear(), 2025);
});

Deno.test('periodoDe: un rango a medida se compara con los mismos dias justo antes', () => {
  const p = periodoDe('rango', 0, AHORA, { desde: new Date(2026, 9, 10), hasta: new Date(2026, 9, 19, 23, 59, 59) });
  assertEquals(p.anteriorCompleto.desde.getDate(), 30);
  assertEquals(p.anteriorCompleto.desde.getMonth(), 8);
  assertEquals(p.anteriorCompleto.hasta.getDate(), 9);
});

Deno.test('medir: los ingresos no llevan propina y solo cuentan los del rango', () => {
  const p = periodoDe('mes', 0, AHORA);
  const m = medir(p.visto, [cobro(2, 5000, 10, { propina_cents: 500 }), cobro(3, 3000), cobro(1, 9999, 9)], [], () => 0);
  assertEquals(m.ingresosCents, 7500);
  assertEquals(m.propinasCents, 500);
  assertEquals(m.cobros, 2);
  assertEquals(m.ticketMedioCents, 3750);
});

Deno.test('medir: sin cobros no hay ticket medio, no un cero', () => {
  const p = periodoDe('mes', 0, AHORA);
  assertEquals(medir(p.visto, [], [], () => 0).ticketMedioCents, null);
});

Deno.test('medir: la tasa de ausencia no cuenta las canceladas, que si avisaron', () => {
  const p = periodoDe('mes', 0, AHORA);
  const m = medir(p.visto, [], [cita({}), cita({}), cita({}), cita({ estado: 'no_presentada' }), cita({ estado: 'cancelada' })], () => 2000);
  assertEquals(m.citasHechas, 3);
  assertEquals(m.ausencias, 1);
  assertEquals(m.canceladas, 1);
  assertEquals(m.tasaAusenciaPct, 25);
  assertEquals(m.perdidoAusenciasCents, 2000);
});

Deno.test('medir: lo que aun no ha pasado no cuenta como hecho', () => {
  const p = periodoDe('mes', 0, AHORA);
  const m = medir(p.visto, [], [cita({ inicio: new Date(2026, 10, 20, 10).toISOString(), estado: 'confirmada' })], () => 0);
  assertEquals(m.citasHechas, 0);
});

Deno.test('medir: las hechas sin cobrar se valoran a catalogo', () => {
  const p = periodoDe('mes', 0, AHORA);
  const m = medir(p.visto, [], [cita({ cobrada: false }), cita({ cobrada: false, estado: 'confirmada' })], () => 2500);
  assertEquals(m.sinCobrar, 1);
  assertEquals(m.sinCobrarCents, 2500);
});

Deno.test('conCobroDelLibro: un cobro en el libro vale aunque citas.cobrada diga que no', () => {
  const [a, b] = conCobroDelLibro([cita({ id: 'a', cobrada: false }), cita({ id: 'b', cobrada: false })], [{ cita_id: 'a' }]);
  assertEquals(a.cobrada, true);
  assertEquals(b.cobrada, false);
});

Deno.test('variacion no compara contra cero ni contra nada', () => {
  assertEquals(variacion(100, 0), null);
  assertEquals(variacion(100, null), null);
  assertEquals(variacion(120, 100), 20);
});

Deno.test('serieAcumulada: se corta en hoy y la referencia sigue hasta el final', () => {
  const p = periodoDe('mes', 0, AHORA);
  const s = serieAcumulada(p, [cobro(2, 1000), cobro(5, 500), cobro(3, 700, 9), cobro(20, 300, 9)]);
  assertEquals(s.length, 30);
  assertEquals(s[1].valor, 1000);
  assertEquals(s[5].valor, 1500);
  assertEquals(s[6].valor, null);
  assertEquals(s[2].referencia, 700);
  assertEquals(s[29].referencia, 1000);
});

Deno.test('serieAcumulada: por meses en un anio', () => {
  const p = periodoDe('anio', 0, AHORA);
  const s = serieAcumulada(p, [cobro(2, 1000, 0), cobro(2, 500, 3)]);
  assertEquals(s.length, 12);
  assertEquals(s[0].valor, 1000);
  assertEquals(s[3].valor, 1500);
  assertEquals(s[11].valor, null);
});

Deno.test('mayoresCambios encuentra lo que mas sube y lo que mas baja', () => {
  const r = mayoresCambios(new Map([['a', 100], ['b', 50]]), new Map([['a', 40], ['b', 90], ['c', 10]]));
  assertEquals(r.sube?.id, 'a');
  assertEquals(r.baja?.id, 'b');
  assertEquals(r.baja?.diferencia, -40);
});

const medidas = (over: Partial<Medidas>): Medidas => ({
  ingresosCents: 0, propinasCents: 0, descuentosCents: 0, cobros: 0, ticketMedioCents: null, citasHechas: 0, ausencias: 0, canceladas: 0,
  tasaAusenciaPct: null, perdidoAusenciasCents: 0, clientas: 0, sinCobrar: 0, sinCobrarCents: 0, ...over,
});

Deno.test('descomponerIngresos: volumen y ticket suman exactamente la diferencia', () => {
  const a = medidas({ ingresosCents: 120000, cobros: 40, ticketMedioCents: 3000 });
  const b = medidas({ ingresosCents: 100000, cobros: 25, ticketMedioCents: 4000 });
  const d = descomponerIngresos(a, b)!;
  assertEquals(d.porVolumenCents + d.porTicketCents, 20000);
  assertEquals(d.porVolumenCents, 60000);
  assertEquals(d.porTicketCents, -40000);
  assertEquals(descomponerIngresos(a, medidas({})), null);
});

Deno.test('reposoAprovechado: una cita dentro del reposo se cuenta como aprovechado y sin abrir otro', () => {
  const h = (hh: number, mm = 0) => new Date(2026, 10, 3, hh, mm).toISOString();
  const tinte = cita({ id: 't', inicio: h(10), fin: h(12), fin_activa: h(10, 30), fin_espera: h(11, 30) });
  const corte = cita({ id: 'c', inicio: h(10, 30), fin: h(11) });
  const r = reposoAprovechado([tinte, corte]);
  assertEquals(r.totalMin, 60);
  assertEquals(r.usadoMin, 30);
  assertEquals(r.pct, 50);
  assertEquals(reposoAprovechado([corte]).pct, null);
});

Deno.test('huecoMedioMin: entre citas seguidas del mismo dia y persona, sin descansos largos', () => {
  const h = (hh: number, mm = 0) => new Date(2026, 10, 3, hh, mm).toISOString();
  const r = huecoMedioMin([
    cita({ inicio: h(10), fin: h(11) }),
    cita({ inicio: h(11, 20), fin: h(12) }),
    cita({ inicio: h(16), fin: h(17) }),
  ]);
  assertEquals(r, 20);
  assertEquals(huecoMedioMin([]), null);
});

Deno.test('reservasSolas cuenta lo que no ha apuntado el salon', () => {
  const r = reservasSolas([cita({ canal: 'manual' }), cita({ canal: 'web' }), cita({ canal: 'whatsapp' }), cita({ canal: 'web', estado: 'cancelada' })]);
  assertEquals(r.total, 3);
  assertEquals(r.solas, 2);
});

Deno.test('clientasEnRiesgo usa el ciclo de cada una y respeta a quien ya tiene cita', () => {
  const dia = (n: number) => new Date(AHORA.getTime() - n * 86400000);
  const visitas = [
    ...[140, 110, 80, 50].map((n) => ({ clienteId: 'tarde', fecha: dia(n) })),
    ...[130, 100, 70, 10].map((n) => ({ clienteId: 'bien', fecha: dia(n) })),
    ...[130, 100, 70, 40].map((n) => ({ clienteId: 'con-cita', fecha: dia(n) })),
    { clienteId: 'dos-visitas', fecha: dia(90) }, { clienteId: 'dos-visitas', fecha: dia(60) },
    ...[400, 370, 340, 300].map((n) => ({ clienteId: 'perdida', fecha: dia(n) })),
  ];
  const r = clientasEnRiesgo(visitas, new Set(['con-cita']), AHORA);
  assertEquals(r.map((c) => c.clienteId), ['tarde']);
  assertEquals(r[0].cicloDias, 30);
});

Deno.test('accionesDelPeriodo no pasa de cuatro y solo dice lo que hay', () => {
  const base = { gastosCents: 100, enRiesgo: 0, stockBajo: 0, nuevas: 0, pctVuelven: null, conSenales: true, textoEuros: (c: number) => `${c}` };
  assertEquals(accionesDelPeriodo({ ...base, medidas: medidas({ ingresosCents: 100 }) }).length, 0);
  const todas = accionesDelPeriodo({
    ...base, gastosCents: 0, enRiesgo: 3, stockBajo: 2, nuevas: 8, pctVuelven: 25,
    medidas: medidas({ ingresosCents: 100, sinCobrar: 2, ausencias: 4, tasaAusenciaPct: 12 }),
  });
  assertEquals(todas.length, 4);
  assertEquals(todas[0].id, 'sin-cobrar');
});
