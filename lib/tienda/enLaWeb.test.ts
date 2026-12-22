// Ejecutar: deno test --no-check --sloppy-imports lib/tienda/enLaWeb.test.ts
import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { comoSeVe, cuandoSeVe, porQueNoSale } from './enLaWeb.ts';

const panel = (viva: boolean, abierta: boolean) => ({ viva, ajustes: { abierta } });

Deno.test('sin precio, o medido en ml o gramos, no sale en la web', () => {
  assertEquals(porQueNoSale({ precio_cents: 1200 }), null);
  assertEquals(porQueNoSale({ precio_cents: 1200, unidad_medida: 'unidades' }), null);
  assertEquals(porQueNoSale({ precio_cents: 0, unidad_medida: null }), 'precio');
  assertEquals(porQueNoSale({ precio_cents: 1200, unidad_medida: 'mililitros' }), 'medida');
  // Ponerle precio no lo arregla: lo primero es la medida.
  assertEquals(porQueNoSale({ precio_cents: 0, unidad_medida: 'gramos' }), 'medida');
});

Deno.test('lo que falta para que se vea: abrir la tienda o encender el portal', () => {
  assertEquals(cuandoSeVe(panel(true, true)), null);
  assertEquals(cuandoSeVe(panel(false, false)), 'abras la tienda');
  assertEquals(cuandoSeVe(panel(false, true)), 'enciendas tu portal');
  assertEquals(cuandoSeVe(null), null, 'sin saberlo no se dice nada');
});

Deno.test('debajo de «En la web» no se dice nada que no sea verdad', () => {
  const de = (x: { precio_cents?: number; unidad_medida?: 'unidades' | 'mililitros'; stock_actual?: number }, publicado = true, apartadas = 0, cuando: string | null = null) =>
    comoSeVe({ precio_cents: 1200, stock_actual: 2, ...x }, publicado, apartadas, cuando);
  assertEquals(de({}), 'Se ve en tu tienda y se puede apartar.');
  assertEquals(de({}, true, 1), 'Se ve en tu tienda y se puede apartar.');
  assertEquals(de({}, true, 2), 'Se ve en tu tienda, pero está todo apartado.');
  assertEquals(de({ stock_actual: 0 }), 'Sale al final, como agotado.');
  assertEquals(de({}, false), 'Nadie lo ve en tu tienda.');
  assertEquals(de({}, true, 0, 'enciendas tu portal'), 'Se verá cuando enciendas tu portal.');
  assertEquals(de({ precio_cents: 0 }), 'No sale: le falta el precio. Pónselo en «Datos del producto».');
  assertEquals(de({ precio_cents: 0 }, false), 'Nadie lo ve en tu tienda.');
  const enMl = 'En la web se vende por unidades, y este se mide en mililitros.';
  assertEquals([de({ unidad_medida: 'mililitros' }), de({ unidad_medida: 'mililitros' }, false)], [enMl, enMl]);
});
