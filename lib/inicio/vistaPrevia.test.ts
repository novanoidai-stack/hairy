import { assertEquals } from 'jsr:@std/assert';
import { esLocal, vistaDesde } from './vistaPrevia';

Deno.test('en produccion la vista previa no existe, se pida como se pida', () => {
  assertEquals(vistaDesde('www.mechaa.es', '?vista=nuevo'), null);
  assertEquals(vistaDesde('hairy-two.vercel.app', '?vista=nuevo'), null);
  assertEquals(vistaDesde('localhost.mechaa.es', '?vista=nuevo'), null);
});

Deno.test('en local se activa y solo con vistas conocidas', () => {
  assertEquals(vistaDesde('localhost', '?vista=nuevo'), 'nuevo');
  assertEquals(vistaDesde('127.0.0.1', '?vista=quince'), 'quince');
  assertEquals(vistaDesde('localhost', '?vista=inventada'), null);
  assertEquals(vistaDesde('localhost', ''), null);
  assertEquals(esLocal('[::1]'), true);
});
