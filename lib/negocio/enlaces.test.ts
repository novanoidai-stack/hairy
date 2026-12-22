// Ejecutar: deno test --no-check --sloppy-imports lib/negocio/enlaces.test.ts
import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { rutaNegocio, rutaTienda, urlCorta, urlNegocio } from './enlaces.ts';

const sinWeb = { slug: 'el-local', dominio: null };
const conWeb = { slug: 'el-local', dominio: 'el-local.mechaa.es', paginas: { tienda: 'Cartas' } };

Deno.test('sin web propia, las direcciones de siempre', () => {
  assertEquals(urlNegocio(sinWeb, 'reservar'), 'https://www.mechaa.es/app/r/el-local');
  assertEquals(urlNegocio(sinWeb, 'club', '#abc'), 'https://www.mechaa.es/app/club/el-local#abc');
  assertEquals(rutaNegocio(sinWeb, 'tienda', false), '/app/tienda/el-local');
});

Deno.test('con web propia, cortas y en su direccion', () => {
  assertEquals(urlNegocio(conWeb, 'inicio'), 'https://el-local.mechaa.es');
  assertEquals(urlNegocio(conWeb, 'reservar', '?amigo=ABCDE'), 'https://el-local.mechaa.es/reservar?amigo=ABCDE');
  assertEquals(urlNegocio(conWeb, 'tienda'), 'https://el-local.mechaa.es/cartas');
  assertEquals(rutaNegocio(conWeb, 'inicio', true), '/inicio');
});

Deno.test('la tienda solo usa rutas que existen', () => {
  assertEquals(rutaTienda(' CARTAS '), 'cartas');
  assertEquals(rutaTienda('Cartas y sobres'), 'tienda');
  assertEquals(rutaTienda(null), 'tienda');
});

Deno.test('en un cartel, sin https ni www ni lo de detras', () => {
  assertEquals(urlCorta('https://www.mechaa.es/app/r/el-local?x=1'), 'mechaa.es/app/r/el-local');
  assertEquals(urlCorta('https://el-local.mechaa.es/club#llave'), 'el-local.mechaa.es/club');
});
