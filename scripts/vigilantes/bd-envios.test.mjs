// Pruebas de bd-envios. La logica vive en Postgres: aqui solo se comprueba el puente.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { aHallazgos } from './bd-envios.mjs';

describe('bd-envios', () => {
  it('convierte la falta de acuses en un bloqueante con clave estable', () => {
    const [h] = aHallazgos([
      { tipo: 'sin-acuses', nivel: 'bloqueante', ambito: 'vigilancia', funcion: 'whatsapp', titulo: 't', detalle: 'd' },
    ]);
    assert.equal(h.clave, 'bd-envios/sin-acuses:whatsapp');
    assert.equal(h.nivel, 'bloqueante');
  });

  it('sin hallazgos devuelve una lista vacia', () => {
    assert.deepEqual(aHallazgos([]), []);
  });

  it('falla si la RPC no devuelve una lista: el silencio no es un verde', () => {
    assert.throws(() => aHallazgos({ error: 'x' }), /no ha devuelto una lista/);
  });
});
