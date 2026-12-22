// Ejecutar: deno test --no-check --sloppy-imports --allow-env lib/portal/red.test.ts
import { assertEquals, assertRejects } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { ErrorPortal, escribir, leer, llamarEdge } from './red.ts';

// Contesta por el servidor lo que diga cada prueba, y cuenta las veces que se le pide.
async function con<T>(contestar: () => Response | Promise<Response>, que: () => Promise<T>): Promise<{ r?: T; e?: ErrorPortal; veces: number }> {
  const antes = globalThis.fetch;
  let veces = 0;
  globalThis.fetch = (() => {
    veces++;
    return Promise.resolve().then(contestar);
  }) as typeof fetch;
  try {
    return { r: await que(), veces };
  } catch (e) {
    return { e: e as ErrorPortal, veces };
  } finally {
    globalThis.fetch = antes;
  }
}
const json = (cuerpo: unknown, estado = 200) => () => new Response(JSON.stringify(cuerpo), { status: estado });
const pide = () => escribir('tienda_apartar', {});

Deno.test('red: lo que dice el servidor es una respuesta, tambien cuando es que no', async () => {
  assertEquals((await con(json({ codigo: 'KXQR' }), pide)).r, { codigo: 'KXQR' });
  assertEquals((await con(json(null), pide)).r, null);
  const no = await con(json({ message: 'hueco ocupado', code: 'P0001' }, 400), pide);
  assertEquals([no.e?.message, no.e?.codigo, no.e?.sinRespuesta], ['hueco ocupado', 'P0001', false]);
});

Deno.test('red: sin respuesta, o con la de un intermediario, puede haberse hecho', async () => {
  const cortada = await con(() => { throw new TypeError('Failed to fetch'); }, pide);
  assertEquals([cortada.e?.deRed, cortada.e?.sinRespuesta], [true, true]);
  const aMitad = await con(() => new Response(new ReadableStream({ start: (c) => c.error(new Error('corte')) })), pide);
  assertEquals([aMitad.e?.deRed, aMitad.e?.sinRespuesta], [true, true]);
  const pasarela = await con(json({ message: 'An invalid response was received from the upstream server' }, 502), pide);
  assertEquals([pasarela.e?.deRed, pasarela.e?.sinRespuesta], [false, true]);
  assertEquals((await con(() => new Response('<html>', { status: 200 }), pide)).e?.sinRespuesta, true);
  assertEquals((await con(() => new Response(''), pide)).e?.sinRespuesta, true);
});

Deno.test('red: leer se repite una vez si se corta; escribir, nunca', async () => {
  const corte = () => { throw new TypeError('Failed to fetch'); };
  assertEquals((await con(corte, () => leer('web_negocio', {}))).veces, 2);
  assertEquals((await con(corte, pide)).veces, 1);
  assertEquals((await con(json({ message: 'no' }, 400), () => leer('web_negocio', {}))).veces, 1);
});

Deno.test('red: una edge function puede contestar sin cuerpo', async () => {
  assertEquals((await con(() => new Response('', { status: 200 }), () => llamarEdge('validate-captcha', {}))).r, { ok: true, datos: null });
  assertEquals((await con(json({ error: 'x' }, 403), () => llamarEdge('validate-captcha', {}))).r, { ok: false, datos: { error: 'x' } });
  const antes = globalThis.fetch;
  globalThis.fetch = (() => Promise.reject(new TypeError('Failed to fetch'))) as typeof fetch;
  await assertRejects(() => llamarEdge('validate-captcha', {}), ErrorPortal);
  globalThis.fetch = antes;
});
