import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  bonoTexto, construirHistorial, esSimulacion, estadoPrueba, formulaEnUnaLinea, formulasAntiguas, horasDesdePrueba,
  mezclaTexto, productosFavoritos, type BonoFicha, type CitaFicha, type CobroFicha, type FichaColor,
} from './ficha.ts';

const AHORA = new Date('2026-11-06T11:30:00Z');
const servicios = [{ id: 's1', nombre: 'Corte', precio: 20 }, { id: 's2', nombre: 'Color', precio: 45 }];
const profesionales = [{ id: 'p1', nombre: 'Carla' }, { id: 'p2', nombre: 'Ana' }];

const cita = (id: string, inicio: string, estado: string, extra: Partial<CitaFicha> = {}): CitaFicha => ({
  id, inicio, fin: null, estado, servicio_id: 's1', profesional_id: 'p1', notas: null, importe_final: null, cobro_id: null, ...extra,
});
const cobro = (id: string, cita_id: string | null, total: number, extra: Partial<CobroFicha> = {}): CobroFicha => ({
  id, cita_id, cobrado_at: '2026-10-01T12:00:00Z', profesional_id: 'p1', total_cents: total, propina_cents: 0, lineas: [], ...extra,
});
const hist = (citas: CitaFicha[], cobros: CobroFicha[] = []) => construirHistorial(citas, cobros, servicios, profesionales, AHORA);

Deno.test('dos citas el mismo dia son una visita', () => {
  const h = hist([
    cita('a', '2026-10-01T09:00:00Z', 'completada', { servicio_id: 's2' }),
    cita('b', '2026-10-01T10:00:00Z', 'completada', { profesional_id: 'p2' }),
  ], [cobro('c1', 'a', 4500), cobro('c2', 'b', 2000)]);
  assertEquals(h.length, 1);
  assertEquals(h[0].titulo, 'Color + Corte');
  assertEquals(h[0].profesional, 'Carla y Ana');
  assertEquals(h[0].importeCents, 6500);
});

Deno.test('una cancelada el mismo dia que una visita se ve aparte', () => {
  const h = hist([
    cita('a', '2026-10-01T09:00:00Z', 'completada'),
    cita('b', '2026-10-01T10:00:00Z', 'cancelada'),
  ]);
  assertEquals(h.map((f) => f.estado).sort(), ['cancelada', 'hecha']);
});

Deno.test('de lo mas nuevo a lo mas antiguo', () => {
  const h = hist([cita('a', '2026-01-01T09:00:00Z', 'completada'), cita('b', '2026-10-01T09:00:00Z', 'completada')]);
  assertEquals(h.map((f) => f.id), ['b', 'a']);
});

Deno.test('el importe es lo cobrado sin propina', () => {
  const h = hist([cita('a', '2026-10-01T09:00:00Z', 'completada')], [cobro('c', 'a', 5500, { propina_cents: 500 })]);
  assertEquals(h[0].importeCents, 5000);
});

Deno.test('sin cobro usa el importe de la cita y, si no, la tarifa', () => {
  assertEquals(hist([cita('a', '2026-10-01T09:00:00Z', 'completada', { importe_final: 33 })])[0].importeCents, 3300);
  assertEquals(hist([cita('a', '2026-10-01T09:00:00Z', 'completada')])[0].importeCents, 2000);
});

Deno.test('una cita que no se hizo no tiene importe', () => {
  assertEquals(hist([cita('a', '2026-10-01T09:00:00Z', 'no_presentada')])[0].importeCents, null);
  assertEquals(hist([cita('a', '2026-11-20T09:00:00Z', 'confirmada')])[0].estado, 'proxima');
});

Deno.test('los productos de una cita van con su visita', () => {
  const h = hist([cita('a', '2026-10-01T09:00:00Z', 'completada')], [
    cobro('c', 'a', 3800, { lineas: [{ nombre: 'Champú', precio_cents: 1800, cantidad: 1, tipo: 'producto' }, { nombre: 'Corte', precio_cents: 2000, cantidad: 1, tipo: 'servicio' }] }),
  ]);
  assertEquals(h[0].productos, [{ nombre: 'Champú', cantidad: 1, cents: 1800 }]);
});

Deno.test('una compra sin cita tambien es parte de su historia', () => {
  const h = hist([], [cobro('c', null, 1800, { lineas: [{ nombre: 'Champú', precio_cents: 1800, cantidad: 1, tipo: 'producto' }] })]);
  assertEquals(h.length, 1);
  assertEquals(h[0].compraSuelta, true);
  assertEquals(h[0].titulo, 'Compra');
});

Deno.test('un servicio borrado del catalogo no rompe la ficha', () => {
  assertEquals(hist([cita('a', '2026-10-01T09:00:00Z', 'completada', { servicio_id: 'x', profesional_id: 'y' })])[0].titulo, 'Servicio');
});

Deno.test('lo que mas se lleva a casa', () => {
  const lineas = [{ nombre: 'Laca', precio_cents: 900, cantidad: 3, tipo: 'producto' }, { nombre: 'Champú', precio_cents: 1800, cantidad: 1, tipo: 'producto' }, { nombre: 'Corte', precio_cents: 2000, cantidad: 9, tipo: 'servicio' }];
  assertEquals(productosFavoritos([cobro('c', null, 0, { lineas })]), [{ nombre: 'Laca', unidades: 3 }, { nombre: 'Champú', unidades: 1 }]);
});

const color = (extra: Partial<FichaColor> = {}): FichaColor => ({
  id: 'f', cita_id: null, profesional_id: null, tipo_servicio: 'mechas', marca_producto: 'Koleston', created_at: '2026-10-01T09:00:00Z',
  formula: [{ numero: '7/3', gramos: 30 }, { numero: '8/1', gramos: 30 }], oxidante_volumen: 20, oxidante_proporcion: null,
  tiempo_exposicion_min: 35, tecnica_aplicacion: null, base_natural: null, color_previo: null, porcentaje_canas: null, nivel_dano: null,
  resultado_color: null, resultado_satisfactorio: null, resultado_notas: null, incidencias: null, ...extra,
});

Deno.test('la formula se lee en una linea', () => {
  assertEquals(mezclaTexto(color()), '7/3 · 30 g + 8/1 · 30 g');
  assertEquals(formulaEnUnaLinea(color()), '7/3 · 30 g + 8/1 · 30 g · 20 vol · 35 min');
  assertEquals(formulaEnUnaLinea(color({ oxidante_volumen: null, tiempo_exposicion_min: null, formula: [{ numero: '6', gramos: null }] })), '6');
  assertEquals(mezclaTexto(color({ formula: null })), '');
  assertEquals(mezclaTexto(color({ formula: [{ numero: '', gramos: '' }] })), '');
});

Deno.test('tambien lee las mezclas por partes', () => {
  assertEquals(mezclaTexto(color({ formula: [{ tono: '9.1', partes: 2 }, { tono: '10.1', partes: 1 }] })), '9.1 · 2 partes + 10.1 · 1 parte');
});

Deno.test('la prueba de color virtual no es una formula', () => {
  assertEquals(esSimulacion(color({ marca_producto: 'Simulación IA' })), true);
  assertEquals(esSimulacion(color()), false);
});

Deno.test('las formulas apuntadas en la cita se recuperan, de nueva a antigua', () => {
  const f = formulasAntiguas([
    cita('a', '2026-01-01T09:00:00Z', 'completada', { formula_tono: '6/0' }),
    cita('b', '2026-05-01T09:00:00Z', 'completada', { formula_producto: 'Majirel', formula_tiempo_min: 30 }),
    cita('c', '2026-06-01T09:00:00Z', 'completada'),
  ]);
  assertEquals(f.map((x) => x.id), ['b', 'a']);
});

Deno.test('la ultima prueba de alergia manda', () => {
  const p = (id: string, fecha: string, resultado: string | null) => ({ id, solicitada_at: fecha, realizada_at: resultado ? fecha : null, resultado, nota: null });
  assertEquals(estadoPrueba([]).estado, 'sin_prueba');
  assertEquals(estadoPrueba([p('a', '2026-01-01', 'negativa')]).estado, 'negativa');
  assertEquals(estadoPrueba([p('a', '2026-01-01', 'negativa'), p('b', '2026-10-01', null)]).estado, 'pendiente');
  assertEquals(estadoPrueba([p('a', '2026-01-01', null), p('b', '2026-10-01', 'positiva')]).estado, 'positiva');
});

Deno.test('cuenta las horas desde la prueba', () => {
  assertEquals(horasDesdePrueba(null, AHORA), null);
  assertEquals(horasDesdePrueba({ id: 'a', solicitada_at: '2026-11-04T11:30:00Z', realizada_at: null, resultado: null, nota: null }, AHORA), 48);
});

Deno.test('un bono se resume en una frase', () => {
  const b = (extra: Partial<BonoFicha>): BonoFicha => ({ id: 'b', sesiones_totales: 5, sesiones_disponibles: 3, precio_cents: 10000, fecha_caducidad: null, estado: 'activo', servicio: 'Corte', ...extra });
  const hoy = new Date(2026, 10, 6);
  assertEquals(bonoTexto(b({}), hoy), '2 de 5 sesiones usadas');
  assertEquals(bonoTexto(b({ fecha_caducidad: '2026-11-16' }), hoy), '2 de 5 sesiones usadas · caduca en 10 días');
  assertEquals(bonoTexto(b({ fecha_caducidad: '2026-11-01' }), hoy), '2 de 5 sesiones usadas · caducado');
  assertEquals(bonoTexto(b({ sesiones_disponibles: 0 }), hoy), '5 de 5 sesiones usadas · terminado');
  assertEquals(bonoTexto(b({ estado: 'caducado' }), hoy), '2 de 5 sesiones usadas · caducado');
});
