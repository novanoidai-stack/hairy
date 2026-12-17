import { assertEquals, assertStringIncludes } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { leerFilas, separarNuevas } from './importar.ts';

Deno.test('encuentra la cabecera aunque el fichero empiece con otras filas', () => {
  const { clientas } = leerFilas([
    ['Informe de clientes'],
    ['Periodo: 2026'],
    ['Nombre', 'Teléfono', 'Email'],
    ['Lucía', '600 666 777', 'LUCIA@correo.es'],
  ]);
  assertEquals(clientas.length, 1);
  assertEquals(clientas[0].telefono, '+34600666777');
  assertEquals(clientas[0].email, 'lucia@correo.es');
});

Deno.test('ignora las filas de totales', () => {
  const { clientas } = leerFilas([['Nombre'], ['Ana'], ['Total clientes'], ['Periodo 2026']]);
  assertEquals(clientas.map((c) => c.nombre), ['Ana']);
});

Deno.test('lo que no tiene sitio en la ficha va a las notas', () => {
  const { clientas } = leerFilas([['Nombre', 'Notas', 'Reservas'], ['Ana', 'Le gusta corto', 7]]);
  assertStringIncludes(clientas[0].notas ?? '', 'Le gusta corto');
  assertStringIncludes(clientas[0].notas ?? '', '- Reservas: 7');
});

Deno.test('lee alergias, grupos y cumpleanos', () => {
  const { clientas } = leerFilas([
    ['Nombre', 'Alergias', 'Grupos', 'Fecha de nacimiento'],
    ['Ana', 'PPD', 'VIP, Barba', '1990-03-14'],
    ['Eva', '', '', 32946],
    ['Sol', '', '', 'no lo sé'],
  ]);
  assertEquals(clientas[0].alergias, 'PPD');
  assertEquals(clientas[0].etiquetas, ['VIP', 'Barba']);
  assertEquals(clientas[0].fecha_nacimiento, '1990-03-14');
  assertEquals(clientas[1].fecha_nacimiento, '1990-03-14');
  assertEquals(clientas[2].fecha_nacimiento, null);
  assertStringIncludes(clientas[2].notas ?? '', 'no lo sé');
});

Deno.test('sin cabecera reconocible usa la primera columna como nombre', () => {
  const { clientas } = leerFilas([['Ana'], ['Eva']]);
  assertEquals(clientas.map((c) => c.nombre), ['Ana', 'Eva']);
});

Deno.test('fichero vacio', () => {
  assertEquals(leerFilas([]), { clientas: [], repetidas: 0 });
});

Deno.test('la misma clienta dos veces en el fichero entra una', () => {
  const r = leerFilas([['Nombre', 'Teléfono'], ['Ana', '600 666 777'], ['Ana García', '+34600666777'], ['Eva', '611 222 333']]);
  assertEquals(r.clientas.length, 2);
  assertEquals(r.repetidas, 1);
});

Deno.test('dos personas sin telefono y con nombre distinto son dos', () => {
  const r = leerFilas([['Nombre', 'Teléfono'], ['Ana', ''], ['Eva', '']]);
  assertEquals(r.clientas.length, 2);
});

Deno.test('importar dos veces no duplica: se compara por telefono normalizado', () => {
  const { clientas } = leerFilas([['Nombre', 'Teléfono', 'Email'], ['Ana', '600 666 777', ''], ['Eva', '', 'eva@correo.es'], ['Sol', '611 222 333', '']]);
  const { nuevas, yaEstan } = separarNuevas(clientas, [
    { nombre: 'Ana', telefono: '+34600666777', email: null },
    { nombre: 'Eva', telefono: null, email: 'EVA@correo.es' },
  ]);
  assertEquals(nuevas.map((c) => c.nombre), ['Sol']);
  assertEquals(yaEstan.map((c) => c.nombre), ['Ana', 'Eva']);
});
