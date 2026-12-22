// Ejecutar: deno test --no-check --sloppy-imports lib/negocio/recuerdo.test.ts
import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { crearRecuerdo, FRESCA_MS } from './recuerdo.ts';
import type { MarcaNegocio } from './enlaces.ts';

const marca = (slug: string, dominio: string | null = null) => ({ slug, dominio }) as MarcaNegocio;

function montar(respuestas: Array<MarcaNegocio | null | Error>, guardado: Record<string, string> = {}) {
  const caja = new Map(Object.entries(guardado));
  let reloj = 0;
  let pedidas = 0;
  const r = crearRecuerdo({
    pedir: () => {
      pedidas += 1;
      const x = respuestas.shift();
      return x instanceof Error ? Promise.reject(x) : Promise.resolve(x ?? null);
    },
    caja: () => ({ getItem: (k) => caja.get(k) ?? null, setItem: (k, v) => { caja.set(k, v); }, removeItem: (k) => { caja.delete(k); } }),
    ahora: () => reloj,
  });
  return { r, caja, pedidas: () => pedidas, pasar: (ms: number) => { reloj += ms; } };
}

Deno.test('arranca con lo recordado, sin esperar a la red', () => {
  const { r, pedidas } = montar([], { 'mecha:negocio:a': JSON.stringify(marca('el-local', 'el-local.mechaa.es')) });
  assertEquals(r.ficha('a').marca?.dominio, 'el-local.mechaa.es');
  assertEquals(r.ficha('a').sabida, true);
  assertEquals(r.ficha('b').sabida, false);
  assertEquals(r.ficha(null).sabida, false);
  assertEquals(pedidas(), 0);
});

Deno.test('lo recordado que no se entiende no rompe nada', () => {
  const { r } = montar([], { 'mecha:negocio:a': '{roto', 'mecha:negocio:b': '{"slug":""}', 'mecha:negocio:c': '[]' });
  for (const id of ['a', 'b', 'c']) assertEquals(r.ficha(id), { marca: null, sabida: false });
});

Deno.test('cinco pantallas a la vez son una consulta, y otra cuando pasa el rato', async () => {
  const { r, pedidas, pasar } = montar([marca('uno'), marca('dos')]);
  for (let i = 0; i < 5; i++) r.refrescarSiToca('a');
  await r.refrescar('a');
  assertEquals(pedidas(), 1);
  r.refrescarSiToca('a');
  assertEquals(pedidas(), 1);
  pasar(FRESCA_MS);
  r.refrescarSiToca('a');
  await r.refrescar('a');
  assertEquals(pedidas(), 2);
  assertEquals(r.ficha('a').marca?.slug, 'dos');
});

Deno.test('si la red falla, lo que se sabia se queda; y si no se sabia nada, se puede seguir', async () => {
  const { r, caja } = montar([marca('uno', 'uno.mechaa.es'), new Error('sin red'), new Error('sin red')]);
  await r.refrescar('a');
  assertEquals(await r.refrescar('a'), undefined);
  assertEquals(r.ficha('a').marca?.dominio, 'uno.mechaa.es');
  assertEquals(await r.refrescar('b'), undefined);
  assertEquals(r.ficha('b'), { marca: null, sabida: true });
  assertEquals(caja.has('mecha:negocio:b'), false);
});

Deno.test('se avisa solo si algo cambia, y se recuerda', async () => {
  const { r, caja } = montar([marca('uno'), marca('uno')]);
  let avisos = 0;
  r.suscribir(() => { avisos += 1; });
  await r.refrescar('a');
  await r.refrescar('a');
  assertEquals(avisos, 1);
  r.fijar('a', marca('uno', 'uno.mechaa.es'));
  assertEquals(avisos, 2);
  assertEquals(JSON.parse(caja.get('mecha:negocio:a')!).dominio, 'uno.mechaa.es');
  r.fijar('a', null);
  assertEquals(caja.has('mecha:negocio:a'), false);
});
