import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { RAIZ } from './nucleo.mjs';

// LA m DE MECHA ES UNA SOLA (Fase B, 6 nov 2026).
//
// El trazado vive en components/ui/MechaMark.tsx y se copia a mano en el favicon, en los logos y en
// las paginas estaticas, porque ahi no hay un componente que importar. Un invariante repartido sin
// quien lo mire acaba con dos logos: es lo que paso con la llama, que siguio viva en un pie de pagina.

const mark = () => {
  const t = readFileSync(path.join(RAIZ, 'components/ui/MechaMark.tsx'), 'utf8');
  const m = t.match(/MECHA_MARK_PATH =\s*'([^']+)'/);
  assert.ok(m, 'no encuentro MECHA_MARK_PATH: el ancla se ha perdido');
  return m[1];
};

const FLAMA = 'M22.5 3.5c-1 5.5';

test('el favicon y los logos llevan el trazado de MechaMark', () => {
  const d = mark();
  const logos = readdirSync(path.join(RAIZ, 'web/assets')).filter((f) => /^logo-.*\.svg$/.test(f));
  assert.ok(logos.length >= 5, 'faltan los logos en web/assets');
  for (const f of ['web/favicon.svg', ...logos.map((l) => `web/assets/${l}`)]) {
    assert.ok(readFileSync(path.join(RAIZ, f), 'utf8').includes(d), `${f} no lleva la marca de MechaMark`);
  }
});

for (const pagina of ['index', 'acceso', 'demo', 'reservar', 'terminos', 'privacidad', 'cookies', 'especificaciones', 'restablecer', 'salones', 'salon']) {
  test(`web/${pagina}.html lleva la marca nueva y no la llama`, () => {
    const html = readFileSync(path.join(RAIZ, 'web', `${pagina}.html`), 'utf8');
    assert.ok(html.includes(mark()), `web/${pagina}.html no lleva la marca`);
    assert.ok(!html.includes(FLAMA), `web/${pagina}.html sigue con la llama`);
  });
}
