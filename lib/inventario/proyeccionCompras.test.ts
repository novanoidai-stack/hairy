import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { cantidadAReponer, proyectarComprasStock, type ConsumoHistoricoProducto } from './proyeccionCompras.ts';

Deno.test('proyecta 15 dias de autonomia con consumo de 2u/dia y requiere pedido si proveedor tarda 15 dias', () => {
  const p: ConsumoHistoricoProducto = {
    productoId: 'p10',
    nombreProducto: 'Tinte 6.0 Rubio Oscuro 60ml',
    stockActual: 30, // 30 / 2u/dia = 15 dias
    unidadesConsumidasUltimos30Dias: 60, // 2u/dia
    diasDemoraProveedor: 15,
  };

  const res = proyectarComprasStock(p);
  assertEquals(res.consumoDiarioPromedio, 2);
  assertEquals(res.diasAutonomiaRestantes, 15);
  assertEquals(res.requierePedidoInmediato, true);
});

Deno.test('proyecta autonomia holgada de 30 dias si el proveedor tarda solo 3 dias', () => {
  const p: ConsumoHistoricoProducto = {
    productoId: 'p11',
    nombreProducto: 'Laca Fuerte 500ml',
    stockActual: 30,
    unidadesConsumidasUltimos30Dias: 30, // 1u/dia -> 30 dias
    diasDemoraProveedor: 3,
  };

  const res = proyectarComprasStock(p);
  assertEquals(res.consumoDiarioPromedio, 1);
  assertEquals(res.diasAutonomiaRestantes, 30);
  assertEquals(res.requierePedidoInmediato, false);
});

const AHORA = Date.UTC(2026, 10, 6, 12);

Deno.test('sin consumo no hay fecha: no se inventa una autonomia de años', () => {
  const res = proyectarComprasStock({
    productoId: 'p1', nombreProducto: 'Cera', stockActual: 7, unidadesConsumidasUltimos30Dias: 0, diasDemoraProveedor: 3,
  }, AHORA);
  assertEquals(res.diasAutonomiaRestantes, null);
  assertEquals(res.fechaProyectadaAgotamientoISO, null);
  assertEquals(res.requierePedidoInmediato, false);
});

Deno.test('un consumo muy lento no se pierde al redondear', () => {
  const res = proyectarComprasStock({
    productoId: 'p2', nombreProducto: 'Laca', stockActual: 2, unidadesConsumidasUltimos30Dias: 0.3, diasDemoraProveedor: 3,
  }, AHORA);
  assertEquals(res.diasAutonomiaRestantes, 200);
});

Deno.test('la fecha de agotamiento sale del momento que se pasa, no del reloj', () => {
  const res = proyectarComprasStock({
    productoId: 'p3', nombreProducto: 'Tinte', stockActual: 10, unidadesConsumidasUltimos30Dias: 30, diasDemoraProveedor: 3,
  }, AHORA);
  assertEquals(res.fechaProyectadaAgotamientoISO, new Date(AHORA + 10 * 86400000).toISOString());
  assertEquals(res.fechaLimiteEmitirPedidoISO, new Date(AHORA + 7 * 86400000).toISOString());
});

Deno.test('un stock en negativo se queda sin autonomia, no con autonomia negativa', () => {
  const res = proyectarComprasStock({
    productoId: 'p4', nombreProducto: 'Oxidante', stockActual: -3, unidadesConsumidasUltimos30Dias: 30, diasDemoraProveedor: 3,
  }, AHORA);
  assertEquals(res.diasAutonomiaRestantes, 0);
  assertEquals(res.requierePedidoInmediato, true);
});

Deno.test('sin consumo medido se repone hasta el minimo y nada mas', () => {
  const res = cantidadAReponer({
    stockActual: 1, stockMinimo: 4, capacidadEnvase: 1, consumoDiario: null, diasCobertura: 30, diasDemoraProveedor: 3,
  });
  assertEquals(res, { envases: 3, cantidadBase: 3, porConsumo: false });
});

Deno.test('con consumo se pide lo que se gastara durante la cobertura y la entrega', () => {
  // 1 al dia durante 33 dias, con 5 en la estanteria: faltan 28.
  const res = cantidadAReponer({
    stockActual: 5, stockMinimo: 2, capacidadEnvase: 1, consumoDiario: 1, diasCobertura: 30, diasDemoraProveedor: 3,
  });
  assertEquals(res, { envases: 28, cantidadBase: 28, porConsumo: true });
});

Deno.test('el minimo manda si el consumo pide menos', () => {
  const res = cantidadAReponer({
    stockActual: 0, stockMinimo: 6, capacidadEnvase: 1, consumoDiario: 0.05, diasCobertura: 30, diasDemoraProveedor: 3,
  });
  assertEquals(res.envases, 6);
});

Deno.test('en gramos se piden envases enteros y entra lo que traen', () => {
  // Faltan 100 g y el tubo trae 60: son dos tubos, 120 g.
  const res = cantidadAReponer({
    stockActual: 20, stockMinimo: 120, capacidadEnvase: 60, consumoDiario: null, diasCobertura: 30, diasDemoraProveedor: 3,
  });
  assertEquals(res, { envases: 2, cantidadBase: 120, porConsumo: false });
});

Deno.test('un stock negativo cuenta como vacio al pedir', () => {
  const res = cantidadAReponer({
    stockActual: -4, stockMinimo: 3, capacidadEnvase: 1, consumoDiario: null, diasCobertura: 30, diasDemoraProveedor: 3,
  });
  assertEquals(res.envases, 3);
});

Deno.test('si ya hay de sobra no se pide nada', () => {
  const res = cantidadAReponer({
    stockActual: 50, stockMinimo: 3, capacidadEnvase: 1, consumoDiario: 0.1, diasCobertura: 30, diasDemoraProveedor: 3,
  });
  assertEquals(res.envases, 0);
});
