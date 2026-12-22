import { assert, assertAlmostEquals, assertEquals } from 'jsr:@std/assert@0.224.0';
import { PESO_MAXIMO, algunaSinPremio, conPremio, deCada, frecuencias, probabilidades, topeDeLosSobres } from './sobres.ts';
import type { CartaClub, PremioClub } from './tipos.ts';

const carta = (id: string, peso: number, cambios: Partial<CartaClub> = {}): CartaClub => ({
  id, nombre: id, detalle: null, tipo: 'coleccion', fichas: null, premio_id: null, imagen_url: null, peso, al_mes: null,
  activo: true, orden: 1, ...cambios,
});
const premio = (id: string, cambios: Partial<PremioClub> = {}): PremioClub => ({
  id, nombre: id, detalle: null, tipo: 'otro', servicio_id: null, producto_id: null, importe_cents: null, fichas: 100,
  al_mes: 10, por_persona: 1, coste_cents: 100, activo: true, orden: 1, dados: 0, ...cambios,
});
const dePremio = (id: string, peso: number, premio_id: string, cambios: Partial<CartaClub> = {}) => carta(id, peso, { tipo: 'premio', premio_id, ...cambios });
const legible = (t: string) => t.replace(/\u00a0/g, ' ');

const cartas = [
  carta('fichas', 30, { tipo: 'fichas', fichas: 20 }), carta('a', 4), carta('b', 4),
  dePremio('sobre', 8, 'p1'), dePremio('corte', 4, 'p2'),
];
const premios = [premio('p1'), premio('p2')];

// Un azar con semilla (mulberry32): la prueba da siempre lo mismo.
function azar(semilla: number) {
  let x = semilla >>> 0;
  return () => {
    x = (x + 0x6d2b79f5) >>> 0;
    let t = Math.imul(x ^ (x >>> 15), x | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

Deno.test('la formula coincide con repartir doscientos mil sobres como el servidor', () => {
  const p = probabilidades(cartas, premios);
  const r = azar(42);
  const veces = new Map<string, number>();
  let premiados = 0;
  const n = 200_000;
  for (let i = 0; i < n; i++) {
    const mano = new Set<string>();
    let salioPremio = false;
    for (let k = 0; k < 3; k++) {
      const mazo = cartas.filter((c) => c.tipo !== 'premio' || !salioPremio);
      let tira = r() * mazo.reduce((s, c) => s + c.peso, 0);
      const sale = mazo.find((c) => (tira -= c.peso) < 0) ?? mazo[mazo.length - 1];
      if (sale.tipo === 'premio') salioPremio = true;
      mano.add(sale.id);
    }
    if (salioPremio) premiados++;
    for (const id of mano) veces.set(id, (veces.get(id) ?? 0) + 1);
  }
  for (const c of cartas) assertAlmostEquals(p.get(c.id) ?? 0, (veces.get(c.id) ?? 0) / n, 0.005, c.id);
  assertAlmostEquals(conPremio(cartas, premios), premiados / n, 0.005);
});

Deno.test('unos pesos que parecen poca cosa dan premio en seis de cada diez sobres', () => {
  const ejemplo = [
    carta('20', 30, { tipo: 'fichas', fichas: 20 }), carta('50', 15, { tipo: 'fichas', fichas: 50 }),
    dePremio('x', 8, 'p1'), dePremio('y', 6, 'p2'), dePremio('z', 4, 'p1'),
  ];
  assertAlmostEquals(conPremio(ejemplo, premios), 0.636, 0.001);
  assertEquals(deCada(conPremio(ejemplo, premios)), '6 de cada 10 sobres');
});

Deno.test('lo que no puede salir no cuenta', () => {
  const p = probabilidades([
    carta('a', 5), carta('apagada', 5, { activo: false }), carta('sin-peso', 0), carta('ninguna', 5, { al_mes: 0 }),
    dePremio('sin-premio', 5, 'otro'), dePremio('premio-a-cero', 5, 'p3'), dePremio('premio-retirado', 5, 'p4'),
  ], [premio('p3', { al_mes: 0 }), premio('p4', { activo: false })]);
  assertEquals([...p].filter(([, v]) => v > 0), [['a', 1]]);
});

Deno.test('lo que ya ha salido este mes no cambia la cuenta', () => {
  assertEquals(conPremio(cartas, [premio('p1', { dados: 10 }), premio('p2')]), conPremio(cartas, premios));
});

Deno.test('solo con premios, todos los sobres traen uno', () => {
  const solo = [dePremio('x', 6, 'p1'), dePremio('y', 2, 'p2')];
  assertEquals(algunaSinPremio(solo, premios), false);
  assertEquals(conPremio(solo, premios), 1);
  assertEquals(probabilidades(solo, premios), new Map([['x', 0.75], ['y', 0.25]]));
  assertEquals(algunaSinPremio(cartas, premios), true);
});

Deno.test('sin ninguna que pueda salir no hay sobre', () => {
  for (const nada of [[], [carta('a', 5, { activo: false })], [dePremio('x', 5, 'otro')]]) {
    assertEquals(conPremio(nada, premios), 0);
    assertEquals(algunaSinPremio(nada, premios), false);
    assertEquals([...probabilidades(nada, premios).values()].some((v) => v !== 0), false);
  }
});

Deno.test('en palabras', () => {
  assertEquals([1, 0.96, 0.72, 0.5, 0.42, 0.34, 0.08, 0.01].map(deCada), [
    'todos los sobres', 'casi todos los sobres', '7 de cada 10 sobres', '1 de cada 2 sobres', '4 de cada 10 sobres',
    '1 de cada 3 sobres', '1 de cada 13 sobres', '1 de cada 100 sobres',
  ]);
  assertEquals(legible(deCada(0.0002)), '1 de cada 5.000 sobres');
});

Deno.test('lo mas que cuestan al mes: manda el tope mas bajo, el de la carta o el del premio', () => {
  const p = [premio('p1', { al_mes: 30, coste_cents: 350 }), premio('p2', { al_mes: 10, coste_cents: 1500 })];
  const mazo = [carta('a', 50), dePremio('x', 5, 'p1', { al_mes: 4 }), dePremio('y', 5, 'p2')];
  assertEquals(topeDeLosSobres(mazo, p), { cents: 4 * 350 + 10 * 1500, sinTope: [], sinCoste: [] });
  // Dos cartas del mismo premio suman sus topes, sin pasar del suyo.
  const dos = [carta('a', 50), dePremio('x', 5, 'p1', { al_mes: 20 }), dePremio('y', 5, 'p1', { al_mes: 20 })];
  assertEquals(topeDeLosSobres(dos, p).cents, 30 * 350);
});

Deno.test('sin tope no hay maximo, y sin coste no se puede sumar', () => {
  const p = [premio('p1', { al_mes: null }), premio('p2', { coste_cents: 0 }), premio('p3', { al_mes: null })];
  const t = topeDeLosSobres([carta('a', 50), dePremio('x', 5, 'p1'), dePremio('y', 5, 'p2'), dePremio('z', 5, 'p3', { al_mes: 2 })], p);
  assertEquals(t.sinTope.map((x) => x.id), ['p1']);
  assertEquals(t.sinCoste.map((x) => x.id), ['p2']);
  assertEquals(t.cents, 200);
  // La carta apagada no puede salir: no cuesta ni avisa.
  assertEquals(topeDeLosSobres([carta('a', 50), dePremio('x', 5, 'p1', { activo: false })], p).sinTope, []);
});

Deno.test('elegir «1 de cada 100» sale en 1 de cada 100, y las demas conservan su relacion', () => {
  const nueva = dePremio('nueva', 1, 'p1');
  const elegida = frecuencias(cartas, premios, nueva).find((f) => Math.abs(1 / f.p - 100) < 3);
  assert(elegida, 'no se ofrece');
  assert(elegida.escala > 1, 'con pesos de 4 y 30 no hay entero que lo de');
  const guardadas = [...cartas.map((c) => ({ ...c, peso: c.peso * elegida.escala })), { ...nueva, peso: elegida.peso }];
  assert(guardadas.every((c) => Number.isInteger(c.peso) && c.peso >= 1 && c.peso <= PESO_MAXIMO));
  const despues = probabilidades(guardadas, premios);
  assertAlmostEquals(despues.get('nueva') ?? 0, 0.01, 0.001);
  const antes = probabilidades(cartas, premios);
  for (const c of cartas) assertAlmostEquals(despues.get(c.id) ?? 0, antes.get(c.id) ?? 0, 0.01, c.id);
});

Deno.test('de lo mas a menudo a lo mas raro, y nunca lejos de lo que dice', () => {
  for (const c of [...cartas, carta('otra', 1, { tipo: 'fichas', fichas: 10 })]) {
    const lista = frecuencias(cartas, premios, c);
    assert(lista.length >= 8, `${c.id}: ${lista.length}`);
    for (let i = 1; i < lista.length; i++) assert(lista[i].p < lista[i - 1].p, c.id);
  }
});

Deno.test('con los pesos al maximo no se agranda nada: se ofrece solo lo que se puede', () => {
  const lleno = [carta('a', 1000), carta('b', 1000), carta('c', 1000)];
  const lista = frecuencias(lleno, premios, dePremio('nueva', 1, 'p1'));
  assert(lista.every((f) => f.escala === 1));
  assertEquals(lista.some((f) => f.p > 0.8), false);
});

Deno.test('sin nada con que compararla no hay nada que elegir', () => {
  assertEquals(frecuencias([], premios, carta('a', 5)), []);
  assertEquals(frecuencias([dePremio('x', 5, 'p1')], premios, dePremio('y', 5, 'p2')), []);
});
