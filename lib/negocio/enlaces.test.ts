// Ejecutar: deno test --no-check --sloppy-imports lib/negocio/enlaces.test.ts
import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { direccionDe, rutaNegocio, rutaTienda, salida, urlCorta, urlNegocio, urlSuelta } from './enlaces.ts';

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

Deno.test('lo suelto de alguien va en la direccion del negocio, con la misma ruta', () => {
  assertEquals(urlSuelta(conWeb, 'presupuesto', 'a1b2'), 'https://el-local.mechaa.es/app/presupuesto/a1b2');
  assertEquals(urlSuelta(sinWeb, 'resena', 'el-local'), 'https://www.mechaa.es/app/resena/el-local');
  assertEquals(urlSuelta(null, 'presupuesto', 'a1b2'), 'https://www.mechaa.es/app/presupuesto/a1b2');
});

Deno.test('recien cambiado el enlace, manda el nuevo y no el recordado', () => {
  assertEquals(direccionDe(conWeb, 'el-local'), conWeb);
  assertEquals(direccionDe(conWeb), conWeb);
  assertEquals(direccionDe(conWeb, 'otro'), { slug: 'otro' });
  assertEquals(direccionDe(null, 'el-local'), { slug: 'el-local' });
  assertEquals(direccionDe(null, null), null);
});

Deno.test('salir del programa: a lo del negocio si lleva su marca, y si no a Mecha', () => {
  const conPortada = { ...conWeb, paginas: { inicio: true } };
  assertEquals([salida(conPortada, 'web'), salida(conPortada, 'entrar')], ['https://el-local.mechaa.es', '/acceso.html?negocio=el-local']);
  assertEquals(salida(conWeb, 'web'), 'https://el-local.mechaa.es/reservar');
  assertEquals(salida(sinWeb, 'web'), 'https://www.mechaa.es/app/r/el-local');
  assertEquals([salida(null, 'web'), salida(null, 'entrar')], ['/', '/']);
});
