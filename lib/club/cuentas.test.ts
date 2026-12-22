import { assertAlmostEquals, assertEquals } from 'jsr:@std/assert@0.224.0';
import { costeDelMostrador, fichasDeVenta, gastoPara, parteEnPremios } from './cuentas.ts';
import type { PremioClub } from './tipos.ts';

const premio = (cambios: Partial<PremioClub>): PremioClub => ({
  id: 'p', nombre: 'Una bebida', detalle: null, tipo: 'otro', servicio_id: null, producto_id: null, importe_cents: null,
  fichas: 100, al_mes: 100, por_persona: 4, coste_cents: 50, activo: true, orden: 1, dados: 0, ...cambios,
});

Deno.test('si se los llevan todos: unidades por coste, solo lo que esta puesto', () => {
  const c = costeDelMostrador([
    premio({}),
    premio({ id: 'q', al_mes: 10, coste_cents: 400 }),
    premio({ id: 'r', al_mes: 50, coste_cents: 900, activo: false }),
  ]);
  assertEquals(c.cents, 100 * 50 + 10 * 400);
  assertEquals(c.sinTope.length + c.sinCoste.length, 0);
});

Deno.test('lo que no tiene tope o no lleva coste se dice aparte, no se suma como cero', () => {
  const c = costeDelMostrador([premio({ id: 'a', al_mes: null }), premio({ id: 'b', coste_cents: 0 }), premio({ id: 'c', al_mes: 0 })]);
  assertEquals(c.cents, 0);
  assertEquals(c.sinTope.map((p) => p.id), ['a']);
  assertEquals(c.sinCoste.map((p) => p.id), ['b']);
});

Deno.test('lo que hay que gastar para un premio', () => {
  assertEquals(gastoPara(1500, 10), 15000);
  assertEquals(gastoPara(100, 7), 1429);
  assertEquals(gastoPara(100, 0), null);
});

const ajustes = { por_euro: 10, por_euro_tienda: 5 };

Deno.test('las fichas de una venta: cada parte a su precio', () => {
  assertEquals(fichasDeVenta({ serviciosCents: 1500, productosCents: 1200, netoCents: 2700 }, ajustes), 150 + 60);
});

Deno.test('lo que quita un descuento no da fichas, y la cuenta no pierde una por redondeo', () => {
  assertEquals(fichasDeVenta({ serviciosCents: 1500, productosCents: 0, netoCents: 1000 }, ajustes), 100);
  assertEquals(fichasDeVenta({ serviciosCents: 3000, productosCents: 0, netoCents: 1000 }, ajustes), 100);
  assertEquals(fichasDeVenta({ serviciosCents: 1500, productosCents: 0, netoCents: 0 }, ajustes), 0);
  assertEquals(fichasDeVenta({ serviciosCents: 0, productosCents: 0, netoCents: 500 }, ajustes), 0);
});

Deno.test('la parte que se va en premios', () => {
  assertAlmostEquals(parteEnPremios(4500, 560000) ?? 0, 0.80357, 1e-4);
  assertEquals(parteEnPremios(4500, 0), null);
  assertEquals(parteEnPremios(4500, null), null);
});
