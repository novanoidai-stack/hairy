// Ejecutar: deno test --no-check --sloppy-imports --allow-env lib/portal/recorrido.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { euros, loQueFalta, loQueFunciona, pasosDe, type DatosRecorrido } from './recorrido.ts';

const LLAVE = `#${'a1'.repeat(18)}`;
const base: DatosRecorrido = {
  slug: 'el-local', nombre: 'El Local', tipo: 'barberia', logo: null, color: null, direccion: null, telefono: null, idioma: 'es', tema: 'claro',
  dominio: 'el-local.mechaa.es', icono: null, codigos: [], red: null, aCasa: false,
  paginas: { inicio: true, reservar: true, club: false, tienda: null, domicilio: false },
};
const red = { admite: true, cuota_cents: 2900, cuota_desde_cliente: 3, prueba_cents: 4900 };
const todo: DatosRecorrido = { ...base, red, aCasa: true, paginas: { ...base.paginas, club: true } };
const ids = (d: DatosRecorrido, h = '') => pasosDe(d, h).map((p) => p.id);

test('solo se ensena lo que el negocio tiene encendido', () => {
  assert.deepEqual(ids(base), ['inicio', 'web', 'agenda', 'tienda', 'estado']);
  assert.deepEqual(ids(todo), ['inicio', 'web', 'a-casa', 'agenda', 'fichas', 'sobres', 'mesa', 'tienda', 'barberos', 'certificado', 'cuota', 'panel', 'estado']);
});

test('la llave del club va solo al club, y solo si es una llave', () => {
  const conLlave = pasosDe(todo, LLAVE);
  assert.equal(conLlave.find((p) => p.id === 'sobres')?.marco, `/club?ver=sobres${LLAVE}`);
  assert.deepEqual(conLlave.filter((p) => JSON.stringify(p).includes(LLAVE)).map((p) => p.id), ['fichas', 'sobres', 'mesa']);
  assert.equal(pasosDe(todo, '#"><script>').find((p) => p.id === 'fichas')?.marco, '/club');
});

test('los marcos son paginas de su misma direccion', () => {
  for (const p of pasosDe(todo, LLAVE)) if (p.marco) assert.match(p.marco, /^\/[a-z]+(\?[a-z]+=[a-z0-9]+)?(#[0-9a-f]+)?$/, p.id);
});

test('los numeros salen de la cuenta', () => {
  assert.match(pasosDe(todo, '').find((p) => p.id === 'cuota')?.texto ?? '', /29 €/);
  assert.match(pasosDe({ ...todo, red: { ...red, cuota_cents: 3550 } }, '').find((p) => p.id === 'cuota')?.texto ?? '', /35,50 €/);
  assert.equal(euros(348000), '3.480 €');
});

test('lo que ya esta abierto deja de salir en lo que falta', () => {
  const abierta: DatosRecorrido = { ...todo, paginas: { ...todo.paginas, tienda: 'Cartas', domicilio: true } };
  assert.equal(loQueFalta(todo).length, 6);
  assert.deepEqual(loQueFalta(abierta).map(([que]) => que), ['Una sola agenda', 'Tus números', 'Un enlace de pago', 'Permiso para los sobres']);
  assert.ok(loQueFunciona(abierta).includes('La tienda'));
  assert.ok(!loQueFunciona(base).some((x) => /casa|club|certificado/.test(x)));
});
