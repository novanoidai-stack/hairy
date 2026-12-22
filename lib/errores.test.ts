// Ejecutar: deno test --no-check --sloppy-imports --allow-read --allow-env lib/errores.test.ts
import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { mensajeDeError } from './errores.ts';

const repetido = (claves: string) => mensajeDeError({ code: '23505', message: 'duplicate key value violates unique constraint "x"', details: `Key (${claves})=(a, b) already exists.` });

Deno.test('lo repetido se nombra por lo que se repite, no por el negocio', () => {
  assertEquals(repetido('negocio_id, email'), 'Ya existe un registro con el email. Usa uno distinto.');
  assertEquals(repetido('email'), 'Ya existe un registro con el email. Usa uno distinto.');
  assertEquals(repetido('negocio_id'), 'Ya existe un registro con el negocio. Usa uno distinto.');
  assertEquals(repetido('cita_id'), 'Esta cita ya ha sido cobrada.');
});

Deno.test('un permiso que falta dice quien puede, si se sabe', () => {
  assertEquals(mensajeDeError({ code: '42501', message: 'solo_gestor' }), 'Esto lo hace quien lleva el negocio.');
  assertEquals(mensajeDeError({ code: '42501', message: 'permission denied for table productos' }), 'No tienes permisos para hacer esto.');
  // Un codigo que no esta en la lista no se ensena a medio traducir.
  assertEquals(mensajeDeError({ code: '42501', message: 'not_allowed' }), 'No tienes permisos para hacer esto.');
});
