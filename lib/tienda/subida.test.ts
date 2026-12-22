// Ejecutar: deno test --no-check --sloppy-imports lib/tienda/subida.test.ts
import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  enTandas, faltasDe, filaNueva, marcadorDe, porSubir, seEdita, seEstaCreando, subirFila, textoBoton, type FilaSubida, type Puertos,
} from './subida.ts';

const deRed = () => new TypeError('Failed to fetch');

/** Un servidor de mentira que apunta lo que crea y falla cuando se le dice. */
function servidor(fallos: Partial<Record<'foto' | 'crear' | 'respuesta' | 'publicar', Error[]>> = {}) {
  const productos: { id: string; nombre: string; foto: string | null; unidades: number; enLaWeb: boolean }[] = [];
  const pasos: string[] = [];
  const cae = (que: keyof typeof fallos) => { const e = fallos[que]?.shift(); if (e) throw e; };
  const p: Puertos = {
    subirFoto: async (id) => { pasos.push('foto'); cae('foto'); return `https://x/${id}.jpg`; },
    buscarPorFoto: async (foto) => { pasos.push('buscar'); return productos.find((x) => x.foto === foto)?.id ?? null; },
    crear: async (d) => {
      pasos.push('crear');
      cae('crear');
      const id = `p${productos.length + 1}`;
      productos.push({ id, nombre: d.nombre, foto: d.foto, unidades: d.unidades, enLaWeb: false });
      // Creado, pero la respuesta se pierde por el camino.
      cae('respuesta');
      return id;
    },
    publicar: async (id) => { pasos.push('publicar'); cae('publicar'); productos.find((x) => x.id === id)!.enLaWeb = true; },
    esDeRed: (e) => e instanceof TypeError,
    mensaje: (e) => (e as Error).message,
  };
  return { p, productos, pasos };
}

function fila(x: Partial<FilaSubida> = {}) {
  let f: FilaSubida = { ...filaNueva('f1'), nombre: ' Dragón ', precio: '12,50', estado: 'lista', ...x };
  return { get: () => f, avanzar: (c: Partial<FilaSubida>) => { f = { ...f, ...c }; } };
}

Deno.test('una foto acaba siendo un producto en la web', async () => {
  const s = servidor();
  const f = fila({ unidades: 2 });
  assert(await subirFila(f.get(), 'Cartas', s.p, f.avanzar));
  assertEquals(s.productos, [{ id: 'p1', nombre: 'Dragón', foto: 'https://x/f1.jpg', unidades: 2, enLaWeb: true }]);
  assertEquals(f.get().estado, 'hecha');
  assertEquals(s.pasos, ['foto', 'crear', 'publicar']);
});

Deno.test('si falla la foto, se reintenta entera y se puede corregir antes', async () => {
  const s = servidor({ foto: [deRed()] });
  const f = fila();
  assertEquals(await subirFila(f.get(), '', s.p, f.avanzar), false);
  assertEquals([f.get().estado, f.get().error], ['fallo', 'Failed to fetch']);
  assert(seEdita(f.get()));
  assert(await subirFila(f.get(), '', s.p, f.avanzar));
  assertEquals(s.productos.length, 1);
});

Deno.test('creado y sin respuesta: al reintentar se encuentra y no se crea otro', async () => {
  const s = servidor({ respuesta: [deRed()] });
  const f = fila();
  assertEquals(await subirFila(f.get(), '', s.p, f.avanzar), false);
  assertEquals([f.get().enDuda, seEdita(f.get())], [true, false]);
  assert(await subirFila(f.get(), '', s.p, f.avanzar));
  assertEquals(s.productos.length, 1);
  assertEquals(s.productos[0].enLaWeb, true);
  assertEquals(s.pasos, ['foto', 'crear', 'buscar', 'publicar']);
});

Deno.test('no llego a crearse: al reintentar se busca, no esta, y se crea', async () => {
  const s = servidor({ crear: [deRed()] });
  const f = fila();
  await subirFila(f.get(), '', s.p, f.avanzar);
  assert(await subirFila(f.get(), '', s.p, f.avanzar));
  assertEquals(s.productos.length, 1);
  assertEquals(s.pasos, ['foto', 'crear', 'buscar', 'crear', 'publicar']);
});

Deno.test('si el servidor dice que no, la fila se puede corregir', async () => {
  const s = servidor({ crear: [new Error('Ese nombre no vale')] });
  const f = fila();
  await subirFila(f.get(), '', s.p, f.avanzar);
  assertEquals([f.get().enDuda, seEdita(f.get()), f.get().error], [false, true, 'Ese nombre no vale']);
});

Deno.test('creado y sin publicar: solo falta ese paso', async () => {
  const s = servidor({ publicar: [deRed()] });
  const f = fila();
  await subirFila(f.get(), '', s.p, f.avanzar);
  assertEquals([f.get().productoId, seEdita(f.get()), porSubir(f.get())], ['p1', false, true]);
  assert(await subirFila(f.get(), '', s.p, f.avanzar));
  assertEquals(s.pasos, ['foto', 'crear', 'publicar', 'publicar']);
});

Deno.test('parar mientras sube la foto: no se crea nada', async () => {
  const s = servidor();
  const f = fila();
  let parado = false;
  const subirFoto = s.p.subirFoto;
  s.p.subirFoto = async (id) => { parado = true; return subirFoto(id); };
  assertEquals(await subirFila(f.get(), '', s.p, f.avanzar, () => parado), false);
  assertEquals([s.productos.length, f.get().estado, seEdita(f.get())], [0, 'lista', true]);
});

Deno.test('parar cuando ya se esta creando: se acaba y sale a la web', async () => {
  const s = servidor();
  const f = fila();
  let parado = false;
  const crear = s.p.crear;
  s.p.crear = async (d) => { parado = true; assert(seEstaCreando(f.get())); return crear(d); };
  assert(!seEstaCreando(f.get()));
  assert(await subirFila(f.get(), '', s.p, f.avanzar, () => parado));
  assertEquals([s.productos.length, s.productos[0].enLaWeb, f.get().estado, seEstaCreando(f.get())], [1, true, 'hecha', false]);
});

Deno.test('una que falla no para a las demas, y nunca van mas de tres a la vez', async () => {
  let juntas = 0;
  let maximo = 0;
  const hechas: number[] = [];
  await enTandas([1, 2, 3, 4, 5, 6, 7], async (n) => {
    juntas += 1;
    maximo = Math.max(maximo, juntas);
    await new Promise((ok) => setTimeout(ok, 2));
    juntas -= 1;
    if (n !== 4) hechas.push(n);
  });
  assertEquals(maximo, 3);
  assertEquals(hechas.length, 6);
  await enTandas([], () => Promise.reject(new Error('no deberia')));
});

Deno.test('sin nombre o sin precio no sale', () => {
  assertEquals(faltasDe({ nombre: 'Dragón', precio: '12,50' }), null);
  assertEquals(faltasDe({ nombre: '  ', precio: '' }), { nombre: 'Ponle nombre.', precio: 'Ponle precio.' });
  assertEquals(faltasDe({ nombre: 'Dragón', precio: '0' }), { precio: 'Escríbelo así: 12,50' });
  assertEquals(faltasDe({ nombre: 'Dragón', precio: 'doce' }), { precio: 'Escríbelo así: 12,50' });
});

Deno.test('el boton dice lo que va a pasar', () => {
  const con = (...e: FilaSubida['estado'][]) => marcadorDe(e.map((estado, i) => ({ ...filaNueva(String(i)), estado })));
  assertEquals(textoBoton(con('lista', 'lista', 'lista', 'lista'), false, true), 'Poner 4 en la web');
  assertEquals(textoBoton(con('lista'), false, true), 'Poner uno en la web');
  assertEquals(textoBoton(con('lista', 'lista'), false, false), 'Guardar 2 productos');
  assertEquals(textoBoton(con('hecha', 'subiendo', 'lista', 'lista'), true, true), 'Subiendo 2 de 4…');
  assertEquals(textoBoton(con('hecha', 'hecha', 'fallo'), false, true), 'Reintentar la que falta');
  assertEquals(textoBoton(con('hecha', 'fallo', 'fallo'), false, true), 'Reintentar las 2 que faltan');
  assertEquals(textoBoton(con('preparando', 'lista'), false, true), 'Preparando las fotos…');
});
