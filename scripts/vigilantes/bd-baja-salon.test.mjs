// Pruebas de bd-baja-salon. La logica vive en Postgres: aqui solo se comprueba el puente.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { aHallazgos } from './bd-baja-salon.mjs';

describe('bd-baja-salon', () => {
  it('convierte una tabla sin clasificar en un bloqueante con clave estable', () => {
    const [h] = aHallazgos([
      { tipo: 'sin-clasificar', nivel: 'bloqueante', ambito: 'seguridad', funcion: 'tabla_nueva', titulo: 't', detalle: 'd' },
    ]);
    assert.equal(h.clave, 'bd-baja-salon/sin-clasificar:tabla_nueva');
    assert.equal(h.nivel, 'bloqueante');
  });

  it('respeta el nivel aviso de lo pendiente tras una baja', () => {
    const [h] = aHallazgos([
      { tipo: 'storage-pendiente', nivel: 'aviso', ambito: 'seguridad', funcion: 'salon_x', titulo: 't', detalle: 'd' },
    ]);
    assert.equal(h.nivel, 'aviso');
  });

  it('sin hallazgos devuelve una lista vacia', () => {
    assert.deepEqual(aHallazgos([]), []);
  });

  it('falla si la RPC no devuelve una lista: el silencio no es un verde', () => {
    assert.throws(() => aHallazgos({ error: 'x' }), /no ha devuelto una lista/);
  });
});
