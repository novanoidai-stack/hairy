import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { RAIZ } from './nucleo.mjs';
import { comprobarCsp, comprobarPlantilla, comprobarReescrituras, RUTAS_PUBLICAS, textosConMarca } from './portal-ligero.mjs';

const vercel = () => JSON.parse(readFileSync(path.join(RAIZ, 'vercel.json'), 'utf8'));

test('hoy todas las rutas publicas van a su pagina y antes de la app', () => {
  assert.deepEqual(comprobarReescrituras(vercel()), []);
});

test('una ruta que se pierde se detecta', () => {
  const v = vercel();
  v.rewrites = v.rewrites.filter((r) => r.source !== '/app/cita/:id');
  assert.deepEqual(comprobarReescrituras(v), ['/app/cita/:id no se reescribe']);
});

test('una ruta detras del comodin no sirve: ganaria la app', () => {
  const v = vercel();
  const [r] = v.rewrites.splice(v.rewrites.findIndex((x) => x.source === '/app/r/:slug'), 1);
  v.rewrites.push(r);
  assert.deepEqual(comprobarReescrituras(v), ['/app/r/:slug va detras del comodin de la app']);
});

test('una ruta que apunta a otra pagina se detecta', () => {
  const v = vercel();
  v.rewrites.find((r) => r.source === '/app/pagar/:token').destination = '/portal/pago.html';
  assert.equal(comprobarReescrituras(v).length, 1);
});

test('hoy el portal tiene su CSP estricta y la general no le cae encima', () => {
  assert.deepEqual(comprobarCsp(vercel()), []);
});

test('una CSP del portal con unsafe-inline se detecta', () => {
  const v = vercel();
  const h = v.headers.find((x) => x.source.startsWith('/app/(r|')).headers[0];
  h.value = h.value.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'");
  assert.deepEqual(comprobarCsp(v), ['la CSP del portal permite unsafe-inline']);
});

test('sin CSP propia se detecta, y si la general vuelve a cubrir una ruta tambien', () => {
  const v = vercel();
  v.headers = v.headers.filter((x) => !x.source.startsWith('/app/(r|'));
  assert.deepEqual(comprobarCsp(v), ['las paginas publicas no tienen CSP propia']);
  const w = vercel();
  const floja = w.headers.find((x) => x.source.startsWith('/((?!'));
  floja.source = floja.source.replace('app/cita/|', '');
  assert.deepEqual(comprobarCsp(w), ['la CSP general tambien cae sobre /app/cita']);
});

test('la plantilla de hoy esta limpia', () => {
  assert.deepEqual(comprobarPlantilla(readFileSync(path.join(RAIZ, 'components/portal/plantilla.html'), 'utf8')), []);
});

test('un script o un estilo en linea se detectan, un script con src no', () => {
  assert.deepEqual(comprobarPlantilla('<script src="/a.js"></script>'), []);
  assert.deepEqual(comprobarPlantilla('<script>alert(1)</script>'), ['script en linea']);
  assert.deepEqual(comprobarPlantilla('<div style="color:red"></div>'), ['estilos en linea']);
  assert.deepEqual(comprobarPlantilla('<title>Reserva con Mecha</title>'), ['nombra a Mecha']);
});

test('los textos de hoy no nombran a la marca', () => {
  assert.deepEqual(textosConMarca(readFileSync(path.join(RAIZ, 'lib/portalI18n.ts'), 'utf8')), []);
});

test('un texto con la marca se detecta, una mecha de pelo que no sea la palabra suelta tambien cuenta', () => {
  assert.equal(textosConMarca("  ok: 'Reservas con Mecha',\n").length, 1);
  assert.equal(textosConMarca("  ok: 'Reservas online',\n").length, 0);
});

test('las siete rutas publicas estan en la lista', () => {
  assert.equal(Object.keys(RUTAS_PUBLICAS).length, 7);
});
