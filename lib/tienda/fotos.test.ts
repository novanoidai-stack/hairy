// Ejecutar: deno test --no-check --sloppy-imports lib/tienda/fotos.test.ts
import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { medidasReducidas, rutaDeFoto, rutaPropia } from './fotos.ts';

Deno.test('la foto del movil baja a 1200 de lado mayor, sin deformarse', () => {
  assertEquals(medidasReducidas(4032, 3024), { ancho: 1200, alto: 900 });
  assertEquals(medidasReducidas(3024, 4032), { ancho: 900, alto: 1200 });
  assertEquals(medidasReducidas(2000, 2000), { ancho: 1200, alto: 1200 });
});

Deno.test('una foto pequena no se estira', () => {
  assertEquals(medidasReducidas(800, 600), { ancho: 800, alto: 600 });
  assertEquals(medidasReducidas(1200, 1), { ancho: 1200, alto: 1 });
});

Deno.test('una tira muy larga no se queda sin alto, y sin medidas no hay foto', () => {
  assertEquals(medidasReducidas(12000, 3), { ancho: 1200, alto: 1 });
  assertEquals(medidasReducidas(0, 0), { ancho: 0, alto: 0 });
  assertEquals(medidasReducidas(NaN, 10), { ancho: 0, alto: 0 });
});

const BASE = 'https://x.supabase.co/storage/v1/object/public/salon-fotos/';

Deno.test('solo se borra lo que este negocio subio a su carpeta de productos', () => {
  assertEquals(rutaDeFoto('local_1', 'abc'), 'local_1/productos/abc.jpg');
  assertEquals(rutaPropia(`${BASE}local_1/productos/abc.jpg`, 'local_1'), 'local_1/productos/abc.jpg');
  assertEquals(rutaPropia(`${BASE}local_1/productos/abc.jpg?v=2`, 'local_1'), 'local_1/productos/abc.jpg');
  assertEquals(rutaPropia(`${BASE}local_1/portal/fondo.jpg`, 'local_1'), null);
  assertEquals(rutaPropia(`${BASE}local_2/productos/abc.jpg`, 'local_1'), null);
  assertEquals(rutaPropia(`${BASE}local_1/productos/../../local_2/productos/a.jpg`, 'local_1'), null);
  assertEquals(rutaPropia('https://otra.web/foto.jpg', 'local_1'), null);
  assertEquals(rutaPropia(null, 'local_1'), null);
  assertEquals(rutaPropia(`${BASE}%E0%A4%A`, 'local_1'), null);
});
