import { assertEquals } from 'jsr:@std/assert';
import { buscarAyuda, palabrasDe } from './buscar';
import { MAS_PREGUNTADAS, RESPUESTAS } from './respuestas';

const primero = (c: string) => buscarAyuda(c, RESPUESTAS)[0]?.id;

Deno.test('se encuentra con las palabras de la gente, no las del manual', () => {
  assertEquals(primero('link instagram'), 'enlace');
  assertEquals(primero('como anulo una cita'), 'cancelar-cita');
  assertEquals(primero('me vengo de booksy'), 'importar');
  assertEquals(primero('deposito para evitar plantones'), 'senal');
  assertEquals(primero('cambiar mi contraseña'), 'contrasena');
  assertEquals(primero('nif'), 'facturacion');
});

Deno.test('las tildes y mayusculas dan igual', () => {
  assertEquals(primero('SEÑAL'), primero('senal'));
  assertEquals(primero('fórmula de color'), 'formula');
});

Deno.test('lo que no existe no devuelve cualquier cosa', () => {
  assertEquals(buscarAyuda('xyzzy plutonio', RESPUESTAS), []);
  assertEquals(buscarAyuda('   ', RESPUESTAS), []);
  assertEquals(buscarAyuda('como', RESPUESTAS), []);
});

Deno.test('las palabras vacias no cuentan', () => {
  assertEquals(palabrasDe('¿Cómo puedo hacer una cita?'), ['cita']);
});

Deno.test('toda respuesta es corta: esto no es un manual', () => {
  for (const r of RESPUESTAS) assertEquals(r.respuesta.length <= 200, true, `${r.id}: ${r.respuesta.length}`);
});

Deno.test('los ids no se repiten y las destacadas existen', () => {
  const ids = RESPUESTAS.map((r) => r.id);
  assertEquals(new Set(ids).size, ids.length);
  for (const m of MAS_PREGUNTADAS) assertEquals(ids.includes(m), true, m);
});

Deno.test('lo fiscal no promete lo que no hay', () => {
  for (const r of RESPUESTAS) assertEquals(/verifactu/i.test(`${r.pregunta} ${r.respuesta} ${r.claves}`), false, r.id);
});
