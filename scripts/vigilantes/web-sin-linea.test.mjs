import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { RAIZ } from './nucleo.mjs';

// LO QUE PERMITE QUITAR unsafe-inline DE LA CSP (Fase B, 6 nov 2026).
//
// La landing nueva, el acceso, la demo, reservar y las legales no llevan nada en linea, y por eso
// vercel.json les sirve una CSP sin unsafe-inline. Un solo style="" o un onclick="" en una de estas
// paginas no rompe ningun test de tipos: rompe el boton en produccion, en silencio, porque el
// navegador lo bloquea. Por eso se mira aqui, y por eso las dos listas tienen que cuadrar.

const ESTRICTAS = ['index', 'acceso', 'demo', 'barberos-a-domicilio', 'reservar', 'terminos', 'privacidad', 'cookies', 'especificaciones', 'restablecer'];
const vercel = () => JSON.parse(readFileSync(path.join(RAIZ, 'vercel.json'), 'utf8'));
const cspDe = (regla) => regla.headers.find((h) => h.key === 'Content-Security-Policy')?.value;

export function loQueLlevaEnLinea(html) {
  const fuera = [];
  for (const m of html.matchAll(/<script\b([^>]*)>/gi)) {
    if (!/\bsrc=/.test(m[1]) && !/application\/ld\+json/.test(m[1])) fuera.push(`script en linea: ${m[0]}`);
  }
  if (/<style\b/i.test(html)) fuera.push('un bloque <style>');
  if (/\sstyle="/i.test(html)) fuera.push('un atributo style');
  const manejador = html.match(/\son[a-z]+="/i);
  if (manejador) fuera.push(`un manejador en el HTML: ${manejador[0].trim()}`);
  return fuera;
}

for (const pagina of ESTRICTAS) {
  test(`web/${pagina}.html no lleva nada que obligue a unsafe-inline`, () => {
    const ruta = path.join(RAIZ, 'web', `${pagina}.html`);
    assert.ok(existsSync(ruta), `falta web/${pagina}.html`);
    assert.deepEqual(loQueLlevaEnLinea(readFileSync(ruta, 'utf8')), []);
  });
}

test('el detector caza lo que tiene que cazar', () => {
  assert.equal(loQueLlevaEnLinea('<script>alert(1)</script>').length, 1);
  assert.equal(loQueLlevaEnLinea('<p style="color:red">').length, 1);
  assert.equal(loQueLlevaEnLinea('<a onclick="x()">').length, 1);
  assert.equal(loQueLlevaEnLinea('<style>p{}</style>').length, 1);
  assert.deepEqual(loQueLlevaEnLinea('<script src="a.js"></script><script type="application/ld+json">{}</script>'), []);
});

test('vercel.json sirve estas paginas sin unsafe-inline, y el resto con la CSP heredada', () => {
  const reglas = vercel().headers.filter((h) => cspDe(h));
  const estrictas = reglas.filter((h) => !cspDe(h).includes('unsafe-inline'));
  const heredadas = reglas.filter((h) => cspDe(h).includes('unsafe-inline'));
  assert.equal(heredadas.length, 1, 'tiene que haber una sola regla heredada');
  assert.ok(estrictas.some((h) => h.source === '/'), 'la portada tiene que ir con la CSP estricta');
  const paginas = estrictas.find((h) => h.source.includes('acceso'));
  for (const p of ESTRICTAS) assert.ok(paginas.source.includes(p), `${p} no esta en la regla estricta`);
});

test('ninguna ruta recibe dos CSP: las reglas no se pisan', () => {
  const heredada = vercel().headers.find((h) => cspDe(h)?.includes('unsafe-inline'));
  const excluye = new RegExp(`^${heredada.source.replace(/^\/\(/, '/(').replace(/\\\\/g, '\\')}$`);
  // Las paginas publicas de la clienta llevan su propia CSP estricta: ver portal-ligero.
  const portal = ['/app/r/demo', '/app/cita/x', '/app/pago/x', '/app/pagar/x', '/app/presupuesto/x', '/app/contacto/x', '/app/resena/x', '/app/inicio/x', '/app/club/x', '/app/tienda/x', '/app/domicilio/x', '/inicio', '/reservar', '/club', '/cartas', '/tienda', '/productos', '/domicilio'];
  for (const r of ['/', '/index.html', '/acceso.html', '/demo', '/demo.html', '/barberos-a-domicilio', '/barberos-a-domicilio.html', '/reservar.html', '/terminos.html', '/privacidad.html', '/cookies.html', '/especificaciones.html', '/restablecer.html', ...portal]) {
    assert.ok(!excluye.test(r), `${r} tambien cae en la regla heredada`);
  }
  for (const r of ['/admin.html', '/app', '/app/agenda', '/salones', '/calculadora-comisiones.html']) {
    assert.ok(excluye.test(r), `${r} se queda sin CSP`);
  }
});

test('la regla general ya no fija la CSP', () => {
  const general = vercel().headers.find((h) => h.source === '/(.*)');
  assert.equal(cspDe(general), undefined);
});
