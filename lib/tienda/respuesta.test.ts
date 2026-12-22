// Ejecutar: deno test --no-check --sloppy-imports lib/tienda/respuesta.test.ts
import { assert, assertEquals, assertRejects } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { conTope, ErrorTienda, esDeRed, sinRespuesta } from './respuesta.ts';

Deno.test('sin conexion, o si solo contesta la pasarela, no se sabe si llego a hacerse', () => {
  assert(esDeRed(new TypeError('Failed to fetch')));
  assert(esDeRed({ message: 'TypeError: NetworkError when attempting to fetch resource.', details: '', hint: '', code: '' }));
  assert(esDeRed({ message: '<html><h1>504 Gateway Time-out</h1></html>' }));
  assert(esDeRed(new Error('sin_respuesta')));
});

Deno.test('un no de la base de datos si se sabe', () => {
  assert(!esDeRed(new ErrorTienda('soltado', 'Ya lo habían soltado.')));
  assert(!esDeRed({ message: 'duplicate key value violates unique constraint', code: '23505' }));
  assert(!esDeRed({ message: 'solo_gestor', code: '42501' }));
  assert(!esDeRed(new Error('Ya hay un producto con ese nombre.')));
  assert(!esDeRed(null));
});

Deno.test('una peticion que no contesta se da por perdida, y la que contesta pasa tal cual', async () => {
  const e = await assertRejects(() => conTope(new Promise(() => {}), 5));
  assert(sinRespuesta(e) && esDeRed(e));
  assertEquals(await conTope(Promise.resolve(7), 5), 7);
  assert(!sinRespuesta(await assertRejects(() => conTope(Promise.reject(new Error('otra cosa')), 5))));
});
