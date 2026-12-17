import assert from 'node:assert/strict';
import { test } from 'node:test';
import { estadoDeFlujos, redactar, SQL_INFORME } from './informe-matinal.mjs';

const AHORA = new Date('2026-12-18T07:30:00Z');
const COPIA = { fecha: '2026-12-18', hora: '04:31:10', resultado: 'bien', detalle: 'Copia completa.', fuera: 'enviada a casa-i7' };
const FLUJOS = ['CI', 'Canario', 'Seguridad', 'Vigilancia de la base de datos'].map((nombre) => ({ nombre, conclusion: 'success' }));
const BD = {
  salones: 3, citas_nuevas: 12, citas_hoy: 34, errores: 0, leads_nuevos: 0, leads_sin_contactar: 0,
  soporte_sin_leer: 0, pruebas_caducan: 0,
  vigilancia: [{ origen: 'bd', bloqueantes: 0, horas: 2, titulos: [] }, { origen: 'canario', bloqueantes: 0, horas: 1, titulos: [] }],
};

test('un dia sin nada que mirar lo dice en una linea', () => {
  const t = redactar({ bd: BD, flujos: FLUJOS, copia: COPIA, ahora: AHORA });
  assert.match(t, /^Mecha · vie, 18 dic\n\nTodo en orden\./);
  assert.match(t, /12 citas nuevas · 34 para hoy/);
  assert.match(t, /Copia: bien \(2026-12-18 04:31\)/);
  assert.doesNotMatch(t, /que mirar/);
});

test('lo que hay que mirar va arriba y contado', () => {
  const t = redactar({
    bd: { ...BD, errores: 2, leads_sin_contactar: 1, pruebas_caducan: 1,
      vigilancia: [{ origen: 'bd', bloqueantes: 1, horas: 3, titulos: ['Un salon sin PIN'] }, { origen: 'canario', bloqueantes: 0, horas: 30, titulos: [] }] },
    flujos: FLUJOS.map((f) => (f.nombre === 'CI' ? { ...f, conclusion: 'failure' } : f)),
    copia: { ...COPIA, fuera: 'sin frase en el llavero: no se ha mandado nada' },
    ahora: AHORA,
  });
  assert.match(t, /Hay 7 cosas que mirar:/);
  assert.match(t, /- Copia fuera del portátil: sin frase en el llavero/);
  assert.match(t, /- CI está en rojo en GitHub/);
  assert.match(t, /- 2 errores nuevos en salones reales/);
  assert.match(t, /- 1 lead sin contactar/);
  assert.match(t, /- 1 prueba caduca esta semana/);
  assert.match(t, /- Vigilancia \(bd\): 1 bloqueante\. Un salon sin PIN/);
  assert.match(t, /- El canario lleva 30 h sin correr/);
  assert.match(t, /CI FALLA · Canario bien/);
});

test('la vigilancia de la base de datos no se cuenta dos veces', () => {
  const rojo = FLUJOS.map((f) => (f.nombre === 'Vigilancia de la base de datos' ? { ...f, conclusion: 'failure' } : f));
  const conMotivo = redactar({ bd: { ...BD, vigilancia: [{ origen: 'bd', bloqueantes: 1, horas: 1, titulos: ['Un salon sin PIN'] }] }, flujos: rojo, copia: COPIA, ahora: AHORA });
  assert.match(conMotivo, /Hay una cosa que mirar:\n- Vigilancia \(bd\): 1 bloqueante\. Un salon sin PIN/);
  assert.doesNotMatch(conMotivo, /está en rojo en GitHub/);
  // Sin la base de datos a la vista, lo unico que se sabe es que esta en rojo: se dice.
  const aCiegas = redactar({ bd: { fallo: 'sin red' }, flujos: rojo, copia: COPIA, ahora: AHORA });
  assert.match(aCiegas, /- Vigilancia de la base de datos está en rojo en GitHub/);
});

test('una copia vieja o fallida no pasa por buena', () => {
  assert.match(redactar({ bd: BD, flujos: FLUJOS, copia: { ...COPIA, fecha: '2026-12-15' }, ahora: AHORA }), /La última copia de la base de datos es del 2026-12-15/);
  assert.match(redactar({ bd: BD, flujos: FLUJOS, copia: { ...COPIA, resultado: 'mal', detalle: 'sin extras' }, ahora: AHORA }), /La copia de la base de datos ha fallado: sin extras/);
  // La de ayer por la tarde sigue valiendo esta manana.
  assert.match(redactar({ bd: BD, flujos: FLUJOS, copia: { ...COPIA, fecha: '2026-12-17' }, ahora: AHORA }), /Todo en orden\./);
});

test('lo que no se ha podido mirar se dice, y entonces no hay «todo en orden»', () => {
  const t = redactar({ bd: { fallo: 'la copia diaria está en marcha' }, flujos: { fallo: 'sin red' }, copia: { fallo: 'no hay registro de ninguna copia' }, ahora: AHORA });
  assert.doesNotMatch(t, /Todo en orden/);
  assert.match(t, /No he podido mirar:/);
  assert.match(t, /- la base de datos \(la copia diaria está en marcha\)/);
  assert.match(t, /- GitHub \(sin red\)/);
  assert.match(t, /- la copia de la base de datos \(no hay registro de ninguna copia\)/);
  assert.doesNotMatch(t, /Salones reales/);
});

test('de cada flujo cuenta el ultimo terminado, y un cancelado no tapa un fallo', () => {
  const runs = [
    { name: 'CI', status: 'completed', conclusion: 'failure', createdAt: '2026-12-17T10:00:00Z' },
    { name: 'CI', status: 'completed', conclusion: 'cancelled', createdAt: '2026-12-17T11:00:00Z' },
    { name: 'CI', status: 'in_progress', conclusion: '', createdAt: '2026-12-17T12:00:00Z' },
    { name: 'Canario', status: 'completed', conclusion: 'success', createdAt: '2026-12-17T12:00:00Z' },
  ];
  assert.deepEqual(estadoDeFlujos(runs, ['CI', 'Canario', 'Seguridad']), [
    { nombre: 'CI', conclusion: 'failure' },
    { nombre: 'Canario', conclusion: 'success' },
    { nombre: 'Seguridad', conclusion: null },
  ]);
});

test('el informe solo cuenta: la consulta no saca nombres, telefonos ni correos', () => {
  assert.doesNotMatch(SQL_INFORME, /\b(nombre|telefono|email|autor_nombre|autor_email|mensaje|nota)\b/);
});
