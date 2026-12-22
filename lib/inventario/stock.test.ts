import { assertEquals } from 'jsr:@std/assert@0.224.0';
import {
  agruparPorProveedor, capacidadDe, clasificarSalida, costeBaseMicros, costePedido, csvPedido, estadoDe, lineasDePedido,
  loQueFalta, minimoSospechoso, periodosMes, resumenConsumo, ritmosDeConsumo, salidasDe, textoPedido, valorStock, variacionDe,
  coincideBusqueda, type MovimientoStock, type ProductoStock,
} from './stock.ts';

const AHORA = new Date(2026, 10, 6, 12).getTime();
const DIA = 86400000;
const hace = (d: number) => new Date(AHORA - d * DIA).toISOString();

const producto = (o: Partial<ProductoStock> = {}): ProductoStock => ({
  id: 'p', nombre: 'Champú', categoria: 'venta', precio_cents: 1500, stock_minimo: 4, stock_actual: 10, ...o,
});
const mov = (o: Partial<MovimientoStock>): MovimientoStock => ({
  id: crypto.randomUUID(), producto_id: 'p', tipo: 'salida', unidades: 1, motivo: null, created_at: hace(1), ...o,
});

Deno.test('una salida resta tenga el signo que tenga: cada RPC la guarda a su manera', () => {
  assertEquals(variacionDe({ tipo: 'salida', unidades: 3 }), -3);
  assertEquals(variacionDe({ tipo: 'salida', unidades: -3 }), -3);
  assertEquals(variacionDe({ tipo: 'entrada', unidades: 2 }), 2);
  assertEquals(variacionDe({ tipo: 'ajuste', unidades: -4 }), -4);
});

Deno.test('el consumo de una cita no se cuenta dos veces', () => {
  const salidas = salidasDe(
    [mov({ motivo: 'Consumo en cita', unidades: 5 })],
    [{ producto_id: 'p', cantidad: 5, coste_micros: 100, created_at: hace(1) }],
  );
  assertEquals(salidas.length, 1);
  assertEquals(salidas[0].cantidad, 5);
});

Deno.test('un producto quitado de una cita devuelve lo que salio', () => {
  const salidas = salidasDe([
    mov({ motivo: 'Usado en cita', unidades: -1 }),
    mov({ tipo: 'entrada', motivo: 'Quitado de cita', unidades: 1 }),
  ], []);
  assertEquals(salidas.reduce((s, x) => s + x.cantidad, 0), 0);
});

Deno.test('deshacer una salida la anula y deshacer una entrada no cuenta como gasto', () => {
  const anulada = salidasDe([mov({ unidades: 2, motivo: 'Uso en cabina' }), mov({ tipo: 'entrada', unidades: 2, motivo: 'Deshacer' })], []);
  assertEquals(anulada.reduce((s, x) => s + x.cantidad, 0), 0);
  assertEquals(salidasDe([mov({ tipo: 'salida', unidades: 3, motivo: 'Deshacer' })], []).length, 0);
});

Deno.test('una venta anulada se resta de las ventas, y un vale devuelto de los regalos', () => {
  const [vendido, vuelto] = salidasDe([
    mov({ unidades: -2, motivo: 'venta', referencia_tipo: 'cobro' }),
    mov({ tipo: 'entrada', unidades: 2, motivo: 'Deshacer', referencia_tipo: 'cobro' }),
  ], []);
  assertEquals([vendido.clase, vuelto.clase, vendido.cantidad + vuelto.cantidad], ['venta', 'venta', 0]);
  const [regalado, devuelto] = salidasDe([
    mov({ unidades: -1, motivo: 'regalo', referencia_tipo: 'vale' }),
    mov({ tipo: 'entrada', unidades: 1, motivo: 'Deshacer', referencia_tipo: 'vale' }),
  ], []);
  assertEquals([regalado.clase, devuelto.clase, regalado.cantidad + devuelto.cantidad], ['merma', 'merma', 0]);
});

Deno.test('un recuento no es consumo', () => {
  assertEquals(salidasDe([mov({ tipo: 'ajuste', unidades: -6 })], []).length, 0);
});

Deno.test('las salidas se clasifican por lo que dice el motivo', () => {
  assertEquals(clasificarSalida('venta', 'cobro'), 'venta');
  assertEquals(clasificarSalida('Venta en mostrador'), 'venta');
  assertEquals(clasificarSalida('Uso en cabina'), 'uso');
  assertEquals(clasificarSalida('Merma'), 'merma');
  assertEquals(clasificarSalida('Se ha roto'), 'merma');
  assertEquals(clasificarSalida(null), 'otro');
});

Deno.test('un producto por unidades cuesta lo que cuesta su envase', () => {
  assertEquals(costeBaseMicros(producto({ coste_envase_cents: 850 })), 8_500_000);
  assertEquals(capacidadDe(producto()), 1);
});

Deno.test('sin coste no hay cero: hay null', () => {
  assertEquals(costeBaseMicros(producto()), null);
  assertEquals(costeBaseMicros(producto({ coste_envase_cents: 0 })), null);
});

Deno.test('dos salidas el mismo dia no bastan para prometer una fecha', () => {
  const salidas = salidasDe([mov({ unidades: 2, created_at: hace(3) }), mov({ unidades: 2, created_at: hace(3) })], []);
  assertEquals(ritmosDeConsumo(salidas, AHORA).get('p')?.fiable, false);
});

Deno.test('tres dias con salidas dan ritmo y fecha de agotamiento', () => {
  const salidas = salidasDe([20, 12, 4].map((d) => mov({ unidades: 4, created_at: hace(d) })), []);
  const ritmo = ritmosDeConsumo(salidas, AHORA).get('p') ?? null;
  assertEquals(ritmo?.fiable, true);
  assertEquals(ritmo?.consumoDiario, 12 / 20);
  const e = estadoDe(producto({ stock_actual: 6, stock_minimo: 2 }), ritmo, AHORA);
  assertEquals(e.diasRestantes, 10);
  assertEquals(e.nivel, 'pronto');
});

Deno.test('sin consumo fiable el estado no trae fecha', () => {
  const e = estadoDe(producto({ stock_actual: 1 }), null, AHORA);
  assertEquals(e.nivel, 'bajo');
  assertEquals(e.diasRestantes, null);
});

Deno.test('un minimo de cero significa no me avises', () => {
  assertEquals(estadoDe(producto({ stock_actual: 0, stock_minimo: 0 }), null, AHORA).nivel, 'ok');
});

Deno.test('lo agotado va antes que lo bajo y lo bajo antes que lo que se acaba pronto', () => {
  const lista = loQueFalta([
    { producto: producto({ id: 'a', nombre: 'A' }), nivel: 'pronto', ritmo: null, diasRestantes: 3, fechaFinISO: null },
    { producto: producto({ id: 'b', nombre: 'B' }), nivel: 'bajo', ritmo: null, diasRestantes: null, fechaFinISO: null },
    { producto: producto({ id: 'c', nombre: 'C' }), nivel: 'agotado', ritmo: null, diasRestantes: null, fechaFinISO: null },
    { producto: producto({ id: 'd', nombre: 'D' }), nivel: 'ok', ritmo: null, diasRestantes: null, fechaFinISO: null },
  ]);
  assertEquals(lista.map((e) => e.producto.id), ['c', 'b', 'a']);
});

Deno.test('el pedido se agrupa por proveedor y lo que no tiene va al final', () => {
  const estados = [
    producto({ id: 'a', nombre: 'A', proveedor: null, stock_actual: 0, coste_envase_cents: 100 }),
    producto({ id: 'b', nombre: 'B', proveedor: 'Zeta', stock_actual: 1 }),
    producto({ id: 'c', nombre: 'C', proveedor: 'alfa', stock_actual: 2, coste_envase_cents: 200 }),
    producto({ id: 'd', nombre: 'D', proveedor: 'ALFA ', stock_actual: 3, coste_envase_cents: 300 }),
  ].map((p) => estadoDe(p, null, AHORA));
  const grupos = agruparPorProveedor(lineasDePedido(estados));
  assertEquals(grupos.map((g) => g.lineas.length), [2, 1, 1]);
  assertEquals(grupos[2].proveedor, null);
  assertEquals(costePedido(grupos[0].lineas), { cents: 2 * 200 + 1 * 300, sinCoste: 0 });
  assertEquals(costePedido(grupos[1].lineas), { cents: 0, sinCoste: 1 });
});

Deno.test('en gramos se piden envases y el coste es por envase', () => {
  const e = estadoDe(producto({
    id: 't', nombre: 'Tinte 7.1', unidad_medida: 'gramos', capacidad_envase: 60, coste_envase_cents: 850,
    stock_actual: 20, stock_minimo: 120,
  }), null, AHORA);
  const [l] = lineasDePedido([e]);
  assertEquals(l.envases, 2);
  assertEquals(costePedido([l]).cents, 1700);
});

Deno.test('el texto del pedido no enseña costes', () => {
  const [l] = lineasDePedido([estadoDe(producto({ nombre: 'Laca', stock_actual: 1, coste_envase_cents: 999, codigo_barras: '123' }), null, AHORA)]);
  const texto = textoPedido({ proveedor: 'Color Pro', lineas: [l] }, 'Salón Ana', '6 de noviembre');
  assertEquals(texto, 'Pedido para Color Pro\nSalón Ana · 6 de noviembre\n\n3 × Laca (123)');
});

Deno.test('el CSV escapa lo que romperia las columnas', () => {
  const [l] = lineasDePedido([estadoDe(producto({ nombre: 'Laca; "extra"', stock_actual: 3, coste_envase_cents: 1250 }), null, AHORA)]);
  const csv = csvPedido({ proveedor: 'Pro', lineas: [l] }).split('\r\n');
  assertEquals(csv[1], 'Pro;"Laca; ""extra""";;1;unidad;12,50;12,50');
});

Deno.test('un mes en curso se compara con los mismos dias del anterior', () => {
  const { actual, anterior } = periodosMes(new Date(2026, 2, 31, 10).getTime(), 0);
  assertEquals(new Date(actual.desdeMs).getDate(), 1);
  assertEquals(new Date(anterior.hastaMs).getMonth(), 1);
  assertEquals(new Date(anterior.hastaMs).getDate(), 28);
});

Deno.test('un mes cerrado se compara con el mes entero anterior', () => {
  const { actual, anterior } = periodosMes(AHORA, 1);
  assertEquals(new Date(actual.desdeMs).getMonth(), 9);
  assertEquals(new Date(actual.hastaMs).getMonth(), 10);
  assertEquals(new Date(anterior.desdeMs).getMonth(), 8);
});

Deno.test('el consumo sin coste se dice y no suma cero euros', () => {
  const productos = [producto({ id: 'a', nombre: 'A', coste_envase_cents: 500 }), producto({ id: 'b', nombre: 'B' })];
  const salidas = salidasDe([
    mov({ producto_id: 'a', unidades: 2, motivo: 'venta', referencia_tipo: 'cobro', created_at: hace(1) }),
    mov({ producto_id: 'b', unidades: 3, motivo: 'Uso en cabina', created_at: hace(2) }),
  ], []);
  const { actual, anterior } = periodosMes(AHORA, 0);
  const r = resumenConsumo(productos, salidas, actual, anterior);
  assertEquals(r.costeCents, 1000);
  assertEquals(r.sinCoste, 1);
  assertEquals(r.unidades, 5);
  assertEquals(r.porClase.venta, 2);
  assertEquals(r.porClase.uso, 3);
  assertEquals(r.lineas.find((l) => l.id === 'b')?.costeCents, null);
});

Deno.test('gramos y unidades se suman en envases, no en gramos', () => {
  const productos = [producto({ id: 't', unidad_medida: 'gramos', capacidad_envase: 60, coste_envase_cents: 600 }), producto({ id: 'u' })];
  const salidas = salidasDe(
    [mov({ producto_id: 'u', unidades: 1, created_at: hace(1) })],
    [{ producto_id: 't', cantidad: 30, coste_micros: 0, created_at: hace(1) }],
  );
  const { actual, anterior } = periodosMes(AHORA, 0);
  const r = resumenConsumo(productos, salidas, actual, anterior);
  assertEquals(r.unidades, 1.5);
  assertEquals(r.lineas.find((l) => l.id === 't')?.costeCents, 300);
});

Deno.test('la comparacion sale de los mismos dias del mes anterior', () => {
  const productos = [producto()];
  const salidas = salidasDe([
    mov({ unidades: 6, created_at: new Date(2026, 10, 3).toISOString() }),
    mov({ unidades: 4, created_at: new Date(2026, 9, 3).toISOString() }),
    mov({ unidades: 50, created_at: new Date(2026, 9, 20).toISOString() }),
  ], []);
  const { actual, anterior } = periodosMes(AHORA, 0);
  assertEquals(resumenConsumo(productos, salidas, actual, anterior).variacionPct, 50);
});

Deno.test('el valor a PVP de un producto en gramos va por envases, no por gramos', () => {
  const v = valorStock([producto({ unidad_medida: 'gramos', capacidad_envase: 60, precio_cents: 900, stock_actual: 600, coste_envase_cents: 600 })], [], AHORA);
  assertEquals(v.pvpCents, 9000);
  assertEquals(v.costeCents, 6000);
});

Deno.test('el valor no cuenta como cero lo que no tiene coste: lo cuenta aparte', () => {
  const v = valorStock([producto({ id: 'a', coste_envase_cents: 200, stock_actual: 3 }), producto({ id: 'b', stock_actual: 2 })], [], AHORA);
  assertEquals(v.costeCents, 600);
  assertEquals(v.sinCoste, 1);
  assertEquals(v.conExistencias, 2);
});

Deno.test('sin salidas registradas no se llama parado a todo', () => {
  assertEquals(valorStock([producto({ coste_envase_cents: 200 })], [], AHORA).paradoCents, null);
});

Deno.test('parado es lo que no se ha movido y sigue en la estanteria', () => {
  const productos = [
    producto({ id: 'a', coste_envase_cents: 200, stock_actual: 3, ultima_modificacion: hace(200) }),
    producto({ id: 'b', coste_envase_cents: 200, stock_actual: 3, ultima_modificacion: hace(2) }),
  ];
  const salidas = salidasDe([mov({ producto_id: 'b', unidades: 1, created_at: hace(2) })], []);
  const v = valorStock(productos, salidas, AHORA);
  assertEquals(v.paradoCents, 600);
  assertEquals(v.paradoProductos, 1);
});

Deno.test('el minimo por defecto se delata cuando casi todo sale bajo minimo', () => {
  const productos = Array.from({ length: 20 }, (_, i) => producto({ id: String(i), stock_actual: 2, stock_minimo: 5 }));
  assertEquals(minimoSospechoso(productos), { minimo: 5, afectados: 20 });
  assertEquals(minimoSospechoso(productos.slice(0, 5)), null);
});

Deno.test('el buscador ignora tildes y mira codigo y proveedor', () => {
  const p = producto({ nombre: 'Champú sólido', proveedor: 'Color Pro', codigo_barras: '8412' });
  assertEquals(coincideBusqueda(p, 'champu'), true);
  assertEquals(coincideBusqueda(p, 'color'), true);
  assertEquals(coincideBusqueda(p, '8412'), true);
  assertEquals(coincideBusqueda(p, 'laca'), false);
});
