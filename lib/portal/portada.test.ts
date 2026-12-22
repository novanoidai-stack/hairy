// Ejecutar: deno test --no-check --sloppy-imports lib/portal/portada.test.ts
import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { agruparServicios, escalera, fotosDePortada, redesDe, ultimasCosas } from './portada.ts';

Deno.test('portada: los servicios van por categorias, en el orden en que llegan', () => {
  const s = (nombre: string, categoria: string | null) => ({ nombre, categoria });
  const grupos = agruparServicios([s('Corte', 'Corte'), s('Regalo', null), s('Tinte', 'Color'), s('Barba', 'Corte'), s('Otro', '  ')]);
  assertEquals(grupos.map((g) => [g.categoria, g.servicios.map((x) => x.nombre)]), [
    ['Corte', ['Corte', 'Barba']], ['Color', ['Tinte']], [null, ['Regalo', 'Otro']],
  ]);
  assertEquals(agruparServicios([]), []);
});

Deno.test('portada: la foto de arriba no se repite mas abajo', () => {
  const f = (url: string) => ({ url, alt: null });
  assertEquals(fotosDePortada({ fondo: '/a.jpg', fotos: [f('/a.jpg'), f('/b.jpg'), f('/a.jpg')] }), { principal: f('/a.jpg'), resto: [f('/b.jpg')] });
  assertEquals(fotosDePortada({ fondo: '/a.jpg', fotos: [] }), { principal: f('/a.jpg'), resto: [] });
  assertEquals(fotosDePortada({ fondo: null, fotos: [] }), { principal: null, resto: [] });
  assertEquals(fotosDePortada({ fondo: null, fotos: Array.from({ length: 12 }, (_, i) => f(`/${i}.jpg`)) }).resto.length, 5);
});

Deno.test('portada: de la tienda sale lo ultimo que queda y tiene foto', () => {
  const p = (id: number, quedan: number, imagen: string | null = '/x.jpg') => ({ id, quedan, imagen });
  assertEquals(ultimasCosas([p(1, 3), p(2, 0), p(3, 1, null), p(4, 6), p(5, 1), p(6, 2), p(7, 2)]).map((x) => x.id), [1, 4, 5, 6]);
});

Deno.test('portada: una red que no es una direccion no se enlaza', () => {
  assertEquals(redesDe({ tiktok: 'https://www.tiktok.com/@prueba', instagram: 'https://www.instagram.com/prueba', facebook: 'javascript:alert(1)', youtube: '' }), [
    { nombre: 'Instagram', url: 'https://www.instagram.com/prueba' }, { nombre: 'TikTok', url: 'https://www.tiktok.com/@prueba' },
  ]);
  assertEquals(redesDe(null), []);
});

Deno.test('portada: los premios suben de menos a mas, y si son muchos se ven los extremos', () => {
  const p = (...fichas: number[]) => fichas.map((n) => ({ fichas: n }));
  assertEquals(escalera(p(300, 100, 1500)).map((x) => x.fichas), [100, 300, 1500]);
  assertEquals(escalera(p(900, 100, 200, 300, 400, 500, 600, 700, 800)).map((x) => x.fichas), [100, 300, 500, 700, 900]);
  assertEquals(escalera(p(6, 5, 4, 3, 2, 1)).map((x) => x.fichas), [1, 2, 4, 5, 6]);
  assertEquals(escalera([]), []);
});
