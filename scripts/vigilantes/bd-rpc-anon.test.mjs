// La logica pura del puente. El recorrido real corre en vivo con `npm run vigilar:bd`.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { aHallazgos } from './bd-rpc-anon.mjs';

describe('bd-rpc-anon', () => {
  it('una funcion fuera de la lista blanca bloquea', () => {
    const [h] = aHallazgos([
      { tipo: 'fuera-de-lista', nivel: 'bloqueante', ambito: 'seguridad', funcion: 'upsert_config_fiscal', titulo: 't', detalle: 'd' },
    ]);
    assert.equal(h.nivel, 'bloqueante');
    assert.equal(h.clave, 'bd-rpc-anon/fuera-de-lista:upsert_config_fiscal');
  });

  it('sin filas no hay hallazgos', () => {
    assert.deepEqual(aHallazgos([]), []);
  });

  it('una respuesta que no es lista no pasa en verde', () => {
    assert.throws(() => aHallazgos({ error: 'x' }), /no ha devuelto una lista/);
  });
});
