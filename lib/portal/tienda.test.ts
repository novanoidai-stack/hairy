// Ejecutar: deno test --no-check --sloppy-imports --allow-env lib/portal/tienda.test.ts
import { assert, assertEquals, assertMatch, assertRejects } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { ErrorPortal } from './red.ts';
import { alDia, cabenAun, categorias, claveNueva, claveSinRespuesta, cuantasQuedan, esCarta, fichasQueDa, filtrar, recordar, sonCartas, textoTope, vendeCartas, type Apartado } from './tienda.ts';
import { apartar } from './tiendaRed.ts';

const AHORA = new Date('2026-12-22T14:00:00Z');
const apartado = (id: string, mas: Partial<Apartado> = {}): Apartado => ({
  id, codigo: 'KXQR', producto: 'Una carta', producto_id: 'p1', precio_cents: 1200, unidades: 1,
  hasta: '2026-12-24T20:00:00Z', estado: 'apartado', ...mas,
});

Deno.test('tienda: solo se cuentan las que quedan cuando son pocas', () => {
  assertEquals([-1, 0, 1, 2, 5, 6].map(cuantasQuedan), ['ninguna', 'ninguna', 'ultima', 'pocas', 'pocas', 'de_sobra']);
});

Deno.test('tienda: las categorias salen una vez, en orden y sin vacias', () => {
  assertEquals(categorias([{ categoria: 'Cartas' }, { categoria: null }, { categoria: ' Sobres ' }, { categoria: 'Cartas' }, { categoria: '' }, { categoria: 'general' }]), ['Cartas', 'Sobres']);
});

Deno.test('tienda: solo se llama carta a lo que lo es', () => {
  assert(sonCartas('Cartas', { categoria: null }));
  assert(sonCartas('Cartas', { categoria: 'general' }));
  assert(sonCartas('Tienda', { categoria: 'Cartas' }));
  assert(!sonCartas('Cartas', { categoria: 'Fundas' }));
  assert(!sonCartas('Productos', { categoria: null }));
  assert(vendeCartas('Tienda', [{ categoria: 'Fundas' }, { categoria: 'Cartas' }]));
  assert(!vendeCartas('Tienda', [{ categoria: 'venta' }]));
  assert(!vendeCartas('Cartas', []));
});

Deno.test('tienda: se busca sin tildes y por palabras sueltas', () => {
  const p = (nombre: string, categoria: string | null = null, nota: string | null = null) => ({ nombre, categoria, nota, detalle: null });
  const todo = [p('Dragón de brasas', 'Cartas', 'Primera edición'), p('Sobre del norte', 'Sobres'), p('Rayo del norte', 'Cartas')];
  const nombres = (c: string | null, b: string) => filtrar(todo, c, b).map((x) => x.nombre);
  assertEquals(nombres(null, ''), ['Dragón de brasas', 'Sobre del norte', 'Rayo del norte']);
  assertEquals(nombres(null, ' BRASAS dragon '), ['Dragón de brasas']);
  assertEquals(nombres(null, 'edicion'), ['Dragón de brasas']);
  assertEquals(nombres('Cartas', 'norte'), ['Rayo del norte']);
  assertEquals(nombres(null, 'nada'), []);
});

Deno.test('tienda: las fichas se cuentan como en caja, hacia abajo y sobre el total', () => {
  assertEquals(fichasQueDa(1500, 1, 5), 75);
  assertEquals(fichasQueDa(250, 1, 5), 12);
  assertEquals(fichasQueDa(250, 2, 5), 25);
  assertEquals(fichasQueDa(19, 1, 5), 0);
  assertEquals(fichasQueDa(1500, 1, null), 0);
});

Deno.test('tienda: no se ofrecen mas de las que quedan ni de las que caben por persona', () => {
  assertEquals(cabenAun(6, 3, [], AHORA), 3);
  assertEquals(cabenAun(2, 3, [], AHORA), 2);
  assertEquals(cabenAun(6, 3, [apartado('a', { unidades: 2 })], AHORA), 1);
  assertEquals(cabenAun(6, 3, [apartado('a', { unidades: 2 }), apartado('b', { unidades: 2 })], AHORA), 0);
  // Lo caducado, lo recogido y lo soltado ya no ocupa.
  assertEquals(cabenAun(6, 3, [apartado('a', { hasta: '2026-12-21T20:00:00Z' }), apartado('b', { estado: 'vendido' }), apartado('c', { estado: 'soltado' })], AHORA), 3);
});

Deno.test('tienda: el tope se dice sin asegurar que ya las tiene todas', () => {
  assertEquals([textoTope(3, 1), textoTope(1, 1), textoTope(3, 2), textoTope(1, 2)], ['tope', 'tope_1', 'tope_menos', 'tope_menos']);
});

Deno.test('tienda: el mismo apartado que llega dos veces se guarda una', () => {
  const una = recordar([], apartado('a'));
  assertEquals(recordar(una, apartado('a')).length, 1);
  assertEquals(recordar(una, apartado('b')).map((x) => x.id), ['b', 'a']);
  const muchos = Array.from({ length: 25 }, (_, i) => apartado(String(i)));
  assertEquals(recordar(muchos, apartado('nuevo')).length, 20);
});

Deno.test('tienda: lo apartado se pone al dia con el servidor', () => {
  const mios = ['a', 'b', 'c', 'd'].map((id) => apartado(id));
  const servidor = [apartado('a', { hasta: '2026-12-26T13:00:00Z' }), apartado('b', { estado: 'vendido' }), apartado('c', { estado: 'soltado' })];
  // «d» no viene en la respuesta: se queda, que el codigo hace falta aunque la consulta falle.
  assertEquals(alDia(mios, servidor, AHORA).map((x) => [x.id, x.hasta]), [['a', '2026-12-26T13:00:00Z'], ['d', '2026-12-24T20:00:00Z']]);
});

Deno.test('tienda: lo que caduca se dice dos dias y luego se olvida', () => {
  const justo = new Date('2026-12-24T20:00:00Z');
  assertEquals(alDia([apartado('a')], [], new Date(justo.getTime() - 1))[0].estado, 'apartado');
  assertEquals(alDia([apartado('a')], [], justo)[0].estado, 'caducado');
  assertEquals(alDia([apartado('a', { estado: 'caducado' })], [], new Date('2026-12-27T10:00:00Z')), []);
});

Deno.test('tienda: la clave la acepta la base de datos y no se repite', () => {
  const claves = new Set(Array.from({ length: 200 }, claveNueva));
  assertEquals(claves.size, 200);
  for (const c of claves) assertMatch(c, /^[A-Za-z0-9_-]{8,60}$/);
});

Deno.test('tienda: de un envio sin respuesta se pregunta durante dos horas', () => {
  const cuando = AHORA.getTime();
  const a = (horas: number, guardado: unknown = { clave: 'abc12345', cuando }) => claveSinRespuesta(guardado, cuando + horas * 3600000);
  assertEquals([a(0), a(1.9), a(2), a(48)], ['abc12345', 'abc12345', null, null]);
  // Con el reloj del movil cambiado no se sabe cuanto hace.
  assertEquals(a(-1), null);
  for (const roto of [null, undefined, 'abc12345', {}, { clave: 'abc12345' }, { cuando }]) assertEquals(claveSinRespuesta(roto, cuando), null);
});

Deno.test('tienda: si contesta «nada», no se sabe si se ha apartado', async () => {
  const antes = globalThis.fetch;
  globalThis.fetch = (() => Promise.resolve(new Response('null'))) as typeof fetch;
  try {
    const envio = { p_producto_id: 'p1', p_unidades: 1, p_clave: 'abc12345', p_llave: null, p_nombre: 'Ana', p_telefono: '600000000' };
    assert((await assertRejects(() => apartar('ejemplo', envio), ErrorPortal)).sinRespuesta);
  } finally {
    globalThis.fetch = antes;
  }
});

Deno.test('tienda: una carta se reconoce por la forma de su foto', () => {
  assert(esCarta(630, 880));
  assert(esCarta(600, 825)); // las de 2,5 x 3,5 pulgadas
  assert(!esCarta(800, 800));
  assert(!esCarta(600, 800)); // una foto de movil en vertical
  assert(!esCarta(0, 0));
});
