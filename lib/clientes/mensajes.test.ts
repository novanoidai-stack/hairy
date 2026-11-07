import { assertEquals, assertStringIncludes } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { enlaceWhatsapp, huecoTexto, nombreDePila, textoMensaje } from './mensajes.ts';

Deno.test('se saluda por el nombre de pila', () => {
  assertEquals(nombreDePila('María del Carmen García'), 'María');
  assertEquals(nombreDePila('LUCIA FERNANDEZ'), 'Lucia');
  assertEquals(nombreDePila('  Ana  '), 'Ana');
  assertEquals(nombreDePila(null), '');
});

Deno.test('le toca: con servicio y profesional si se saben', () => {
  assertEquals(textoMensaje('le_toca', { nombre: 'Lucía Fernández', servicio: 'Corte', profesional: 'Carla', salon: 'Studio' }),
    'Hola Lucía, ya te va tocando corte. ¿Te busco un hueco con Carla?\n\nStudio');
  assertEquals(textoMensaje('le_toca', { nombre: 'Ana' }), 'Hola Ana, ya te va tocando. ¿Te busco un hueco?');
});

Deno.test('hueco: dice cuando y con quien', () => {
  assertEquals(textoMensaje('hueco', { nombre: 'Ana', hueco: 'mañana a las 11:30', profesional: 'Carla', servicio: 'Mechas' }),
    'Hola Ana, tengo un hueco mañana a las 11:30 con Carla para mechas. ¿Te lo guardo?');
  assertStringIncludes(textoMensaje('hueco', { nombre: 'Ana' }), 'me ha quedado un hueco libre');
});

Deno.test('se va: ofrece la recompensa si la hay y no inventa una si no', () => {
  assertStringIncludes(textoMensaje('se_va', { nombre: 'Ana', recompensa: 'un tratamiento' }), 'Te guardamos un tratamiento');
  assertEquals(textoMensaje('se_va', { nombre: 'Ana' }).includes('guardamos'), false);
});

Deno.test('el enlace lleva el numero y el texto, y sin telefono no hay enlace', () => {
  assertEquals(enlaceWhatsapp('+34 600 666 777', 'Hola Ana, ¿qué tal?'), 'https://wa.me/34600666777?text=Hola%20Ana%2C%20%C2%BFqu%C3%A9%20tal%3F');
  assertEquals(enlaceWhatsapp(null, 'Hola'), null);
  assertEquals(enlaceWhatsapp('123', 'Hola'), null);
});

Deno.test('el hueco se dice como se diria en voz alta', () => {
  const ahora = new Date(2026, 10, 6, 10, 0);
  assertEquals(huecoTexto(new Date(2026, 10, 6, 17, 0), ahora), 'hoy a las 17:00');
  assertEquals(huecoTexto(new Date(2026, 10, 7, 11, 30), ahora), 'mañana a las 11:30');
  assertStringIncludes(huecoTexto(new Date(2026, 10, 12, 10, 0), ahora), '12 a las 10:00');
});
