import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { contraste } from '../portal/acento.ts';
import { cssDeMarca, marcaDesde, variablesDeMarca } from './marca.ts';

const COLORES = ['#1D1D1F', '#0A7A5C', '#1F5FBF', '#7A3EB1', '#B3246B', '#FFD400', '#FFFFFF', '#000000', '#FF8A00', '#8ED1FC'];

Deno.test('marca: sin color elegido no se pisa nada', () => {
  assertEquals(variablesDeMarca(null), null);
  assertEquals(variablesDeMarca(''), null);
  assertEquals(variablesDeMarca('#f4501e'), null);
  assertEquals(variablesDeMarca('rojo'), null);
  assertEquals(cssDeMarca('#F4501E'), '');
});

Deno.test('marca: cualquier color elegido se lee, en claro y en oscuro', () => {
  for (const c of COLORES) {
    const v = variablesDeMarca(c);
    assert(v, c);
    // Claro: el relleno se despega del blanco, lo escrito encima y el acento como texto pasan AA.
    assert(contraste(v.claro['--m-acento'], '#FFFFFF') >= 3, `${c} relleno claro`);
    assert(contraste(v.claro['--m-acento'], v.claro['--m-sobre-acento']) >= 4.5, `${c} encima claro`);
    assert(contraste(v.claro['--m-acento-hondo'], '#FFFFFF') >= 4.5, `${c} texto claro`);
    // Oscuro: el acento se lee sobre la superficie y lo escrito encima tambien.
    assert(contraste(v.oscuro['--m-acento'], '#1C1C1E') >= 4.5, `${c} acento oscuro`);
    assert(contraste(v.oscuro['--m-acento'], v.oscuro['--m-sobre-acento']) >= 4.5, `${c} encima oscuro`);
  }
});

Deno.test('marca: barrido de 4.096 colores, ninguno deja texto sin leer', () => {
  const h = '0123456789abcdef';
  for (const r of h) for (const g of h) for (const b of h) {
    const c = `#${r}${r}${g}${g}${b}${b}`;
    const v = variablesDeMarca(c);
    if (!v) continue;
    assert(contraste(v.claro['--m-acento'], v.claro['--m-sobre-acento']) >= 4.5, `${c} encima claro`);
    assert(contraste(v.claro['--m-acento'], '#FFFFFF') >= 3, `${c} relleno claro`);
    assert(contraste(v.claro['--m-acento-hondo'], '#FFFFFF') >= 4.5, `${c} texto claro`);
    assert(contraste(v.oscuro['--m-acento'], '#1C1C1E') >= 4.5, `${c} acento oscuro`);
    assert(contraste(v.oscuro['--m-acento'], v.oscuro['--m-sobre-acento']) >= 4.5, `${c} encima oscuro`);
  }
});

Deno.test('marca: un color que ya se lee no se toca', () => {
  const v = variablesDeMarca('#1F5FBF');
  assertEquals(v?.claro['--m-acento'], '#1F5FBF');
  assertEquals(v?.claro['--m-acento-rgb'], '31 95 191');
  assertEquals(v?.claro['--m-sobre-acento'], '#FFFFFF');
});

Deno.test('marca: un negro o un gris en oscuro van en blanco, no en gris de boton apagado', () => {
  for (const c of ['#111111', '#000000', '#5A5F66']) {
    const v = variablesDeMarca(c)!;
    assertEquals([v.oscuro['--m-acento'], v.oscuro['--m-sobre-acento']], ['#F5F5F7', '#000000'], c);
  }
  assert(variablesDeMarca('#7A1022')!.oscuro['--m-acento'] !== '#F5F5F7');
});

Deno.test('marca: las mismas variables que define globals.css, en los dos temas', () => {
  const v = variablesDeMarca('#0A7A5C');
  const esperadas = ['--m-acento', '--m-acento-rgb', '--m-acento-encima', '--m-acento-hondo', '--m-acento-hondo-rgb', '--m-acento-suave', '--m-sobre-acento'];
  assertEquals(Object.keys(v?.claro ?? {}), esperadas);
  assertEquals(Object.keys(v?.oscuro ?? {}), esperadas);
  const css = cssDeMarca('#0A7A5C');
  assert(css.startsWith(':root:root{--m-acento:#0A7A5C;'));
  assert(css.includes('@media screen{:root:root[data-tema="oscuro"]{'));
});

Deno.test('marca: apagada no hay marca; encendida, color y logo validos', () => {
  const portal = { color_acento: '#0A7A5C', logo_url: 'https://ejemplo.test/logo.png' };
  const sinMas = { nombre: null, slug: null, icono: null, tema: null };
  assertEquals(marcaDesde({}, portal), null);
  assertEquals(marcaDesde({ marcaEnPrograma: 'si' }, portal), null);
  assertEquals(marcaDesde({ marcaEnPrograma: true }, portal), { color: '#0A7A5C', logo: 'https://ejemplo.test/logo.png', ...sinMas });
  // Solo logo: el color sigue siendo el de Mecha.
  assertEquals(marcaDesde({ marcaEnPrograma: true }, { color_acento: '#f4501e', logo_url: portal.logo_url }), { color: null, logo: portal.logo_url, ...sinMas });
  // Ni color propio ni logo: no hay nada que poner. Y una direccion que no es https no se pinta.
  assertEquals(marcaDesde({ marcaEnPrograma: true }, { color_acento: '', logo_url: 'javascript:alert(1)' }), null);
  assertEquals(marcaDesde({ marcaEnPrograma: true }, null), null);
  // Con el nombre, la direccion y el icono: son la pestana del navegador, la carga y la pantalla de entrar.
  assertEquals(
    marcaDesde({ marcaEnPrograma: true }, { ...portal, nombre_publico: ' Barberia Sol ', slug: 'sol', icono_url: 'http://ejemplo.test/i.png', tema: 'oscuro' }),
    { color: '#0A7A5C', logo: portal.logo_url, nombre: 'Barberia Sol', slug: 'sol', icono: null, tema: 'oscuro' },
  );
});
