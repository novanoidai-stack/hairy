// Ejecutar: deno test --no-check --sloppy-imports lib/tienda/recordado.test.ts
import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { almacen, apuntarCobrado, apuntarVistos, cobradosSinCerrar, recordarCategoria, ultimaCategoria, vistos } from './recordado.ts';

function caja(inicial: Record<string, string> = {}) {
  const m = new Map(Object.entries(inicial));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } };
}

Deno.test('lo visto se recuerda, y solo avisa si habia algo por ver', () => {
  const c = caja();
  assert(apuntarVistos(c, ['a', 'b']));
  assertEquals(apuntarVistos(c, ['a']), false);
  assertEquals(apuntarVistos(c, []), false);
  assertEquals([...vistos(c)], ['a', 'b']);
});

Deno.test('no crece sin fin: se olvidan los mas viejos', () => {
  const c = caja();
  apuntarVistos(c, Array.from({ length: 299 }, (_, i) => `v${i}`));
  apuntarVistos(c, ['x', 'y', 'z']);
  assertEquals(vistos(c).size, 300);
  assert(!vistos(c).has('v0') && vistos(c).has('z'));
});

Deno.test('un cobro sin cerrar se recuerda con su apartado hasta que se cierra', () => {
  const c = caja();
  const uno = { cobro: 'cobro-1', producto: 'p1' };
  const dos = { cobro: 'cobro-2', producto: null };
  apuntarCobrado(c, 'local', 'apartado-1', uno);
  apuntarCobrado(c, 'local', 'apartado-2', dos);
  assertEquals(cobradosSinCerrar(c, 'local'), { 'apartado-1': uno, 'apartado-2': dos });
  assertEquals(cobradosSinCerrar(c, 'otro'), {});
  apuntarCobrado(c, 'local', 'apartado-1', null);
  assertEquals(cobradosSinCerrar(c, 'local'), { 'apartado-2': dos });
});

Deno.test('la ultima categoria es de cada negocio', () => {
  const c = caja({ 'mecha:tienda:categoria:roto': '{', 'mecha:tienda:categoria:otra-cosa': '7' });
  recordarCategoria(c, 'local', 'Cartas');
  assertEquals(['local', 'otro', 'roto', 'otra-cosa'].map((n) => ultimaCategoria(c, n)), ['Cartas', '', '', '']);
});

Deno.test('con el almacen roto, lleno o sin el, sigue', () => {
  const rota = caja({ 'mecha:tienda:vistos': '{', 'mecha:tienda:cobrados:local': '[1]' });
  assertEquals(vistos(rota).size, 0);
  assertEquals(cobradosSinCerrar(rota, 'local'), {});
  const llena = { getItem: () => null, setItem: () => { throw new Error('QuotaExceeded'); } };
  apuntarCobrado(llena, 'local', 'a', { cobro: 'b', producto: null });
});

Deno.test('donde el navegador no deja guardar, un cobro sin cerrar tampoco se olvida en la visita', () => {
  const g = globalThis as { window?: unknown };
  const antes = Object.getOwnPropertyDescriptor(globalThis, 'window');
  g.window = { get localStorage() { throw new Error('SecurityError'); } };
  try {
    apuntarCobrado(almacen(), 'local', 'a', { cobro: 'cobro', producto: 'p1' });
    assertEquals(cobradosSinCerrar(almacen(), 'local'), { a: { cobro: 'cobro', producto: 'p1' } });
  } finally {
    if (antes) Object.defineProperty(globalThis, 'window', antes); else delete g.window;
  }
});
