import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  mismoTelefono, normalizarTelefono, telefonoCoincide, telefonoLegible, telefonoParaGuardar, telefonoParaWhatsapp,
} from './telefono.ts';

Deno.test('normaliza igual que la BD: solo digitos y sin el 00', () => {
  assertEquals(normalizarTelefono('+34 600-666-777'), '34600666777');
  assertEquals(normalizarTelefono('0034 600 666 777'), '34600666777');
  assertEquals(normalizarTelefono('(600) 66.67.77'), '600666777');
  assertEquals(normalizarTelefono(null), '');
});

Deno.test('H-2.6: un telefono con espacios encuentra al guardado sin ellos', () => {
  assertEquals(telefonoCoincide('600666777', '600 666 777'), true);
  assertEquals(telefonoCoincide('+34600666777', '600 666 777'), true);
  assertEquals(telefonoCoincide('+34600666777', '600-666-777'), true);
});

Deno.test('encuentra aunque el prefijo este en un lado y no en el otro', () => {
  assertEquals(telefonoCoincide('600666777', '+34 600 666 777'), true);
  assertEquals(telefonoCoincide('600666777', '0034600666777'), true);
  assertEquals(telefonoCoincide('+34600666777', '+34 600 666 777'), true);
});

Deno.test('vale un trozo del numero, en cualquier sitio', () => {
  assertEquals(telefonoCoincide('+34600666777', '666 7'), true);
  assertEquals(telefonoCoincide('+34600666777', '777'), true);
  assertEquals(telefonoCoincide('+34600666777', '999'), false);
});

Deno.test('sin digitos en la consulta o sin telefono no coincide', () => {
  assertEquals(telefonoCoincide('+34600666777', 'ana'), false);
  assertEquals(telefonoCoincide(null, '600'), false);
  assertEquals(telefonoCoincide('', '600'), false);
});

Deno.test('dos telefonos iguales con y sin prefijo son el mismo', () => {
  assertEquals(mismoTelefono('600666777', '+34 600 666 777'), true);
  assertEquals(mismoTelefono('600666777', '600666778'), false);
  assertEquals(mismoTelefono('', ''), false);
  assertEquals(mismoTelefono('123', '123'), false);
});

Deno.test('se lee en grupos de tres', () => {
  assertEquals(telefonoLegible('+34600666777'), '600 666 777');
  assertEquals(telefonoLegible('600666777'), '600 666 777');
  assertEquals(telefonoLegible('+447700900123'), '+447700900123');
  assertEquals(telefonoLegible(null), '');
});

Deno.test('WhatsApp necesita el prefijo y no acepta el signo +', () => {
  assertEquals(telefonoParaWhatsapp('600666777'), '34600666777');
  assertEquals(telefonoParaWhatsapp('+34600666777'), '34600666777');
  assertEquals(telefonoParaWhatsapp('+447700900123'), '447700900123');
  assertEquals(telefonoParaWhatsapp('123'), null);
});

Deno.test('al importar se guarda en E.164 y lo raro se respeta', () => {
  assertEquals(telefonoParaGuardar('600 666 777'), '+34600666777');
  assertEquals(telefonoParaGuardar('34600666777'), '+34600666777');
  assertEquals(telefonoParaGuardar('0034 600 666 777'), '+34600666777');
  assertEquals(telefonoParaGuardar('+44 7700 900123'), '+447700900123');
  assertEquals(telefonoParaGuardar('pregunta a su madre'), 'pregunta a su madre');
  assertEquals(telefonoParaGuardar('  '), null);
});
