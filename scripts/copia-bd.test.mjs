import assert from 'node:assert/strict';
import { test } from 'node:test';
import { copiasQueSobran, destinoFuera, filasDeSalida, llevarFuera } from './copia-bd.mjs';

test('lee la lista de filas que da la CLI fuera de un agente (systemd)', () => {
  assert.deepEqual(filasDeSalida('[\n  {\n    "x": 1\n  }\n]\n'), [{ x: 1 }]);
});

test('lee el sobre que da la CLI dentro de una sesion de agente', () => {
  const salida = JSON.stringify({ boundary: 'abc', rows: [{ x: 1 }, { x: 2 }], warning: 'datos no fiables' });
  assert.deepEqual(filasDeSalida(salida), [{ x: 1 }, { x: 2 }]);
});

test('ignora lo que la CLI escriba antes del JSON', () => {
  assert.deepEqual(filasDeSalida('Connecting to remote database...\n[{"x":1}]'), [{ x: 1 }]);
});

test('una tabla dibujada no se toma por datos: falla en voz alta', () => {
  assert.throws(() => filasDeSalida('┌───┐\n│ x │\n├───┤\n│ 1 │\n└───┘\n'), /no ha devuelto JSON/);
});

test('un JSON sin filas tambien falla', () => {
  assert.throws(() => filasDeSalida('{"boundary":"abc"}'), /sin filas/);
});

test('conserva las 14 copias mas nuevas y no toca .ultima.json', () => {
  const dias = Array.from({ length: 16 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);
  assert.deepEqual(copiasQueSobran([...dias, '.ultima.json']), ['2026-12-01', '2026-12-02']);
});

test('el destino de fuera es host:/ruta y nada mas', () => {
  assert.deepEqual(destinoFuera('casa-i7:/srv/copias/mecha'), { host: 'casa-i7', ruta: '/srv/copias/mecha' });
  assert.deepEqual(destinoFuera('yo@caja.local:/srv/x/'), { host: 'yo@caja.local', ruta: '/srv/x' });
  for (const malo of [undefined, '', 'casa-i7', 'casa-i7:relativa', "casa-i7:/srv/x'; rm -rf ~", 'casa-i7:/srv/$(id)', 'casa-i7:/srv/../etc', '-oProxyCommand=x:/srv']) {
    assert.equal(destinoFuera(malo), null, String(malo));
  }
});

test('sin destino o sin frase no se manda nada', () => {
  assert.equal(llevarFuera('2026-12-17', { destino: null, frase: 'x' }), 'no configurada');
  assert.match(llevarFuera('2026-12-17', { destino: { host: 'h', ruta: '/r' }, frase: null }), /sin frase/);
});
