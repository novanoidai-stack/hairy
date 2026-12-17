import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { buscar, indexar, normalizarTexto, prepararConsulta, puntuar } from './busqueda.ts';

const gente = [
  { nombre: 'Adrián Crespo', telefono: '+34622000490', email: 'adri@correo.es', etiquetas: ['Barba'] },
  { nombre: 'Lucía Fernández', telefono: '+34600666777', email: null, etiquetas: ['VIP'] },
  { nombre: 'María Lucía Soto', telefono: '600111222', email: 'msoto@correo.es', etiquetas: [] },
  { nombre: 'Marta García', telefono: null, email: null, etiquetas: null },
];
const lista = gente.map((g) => ({ ...g, i: indexar(g) }));
const nombres = (q: string) => buscar(lista, q, (x) => x.i).map((x) => x.nombre);

Deno.test('sin tildes y sin mayusculas', () => {
  assertEquals(normalizarTexto('  Lucía FERNÁNDEZ '), 'lucia fernandez');
  assertEquals(nombres('lucia'), ['Lucía Fernández', 'María Lucía Soto']);
  assertEquals(nombres('FERNANDEZ'), ['Lucía Fernández']);
});

Deno.test('H-2.6: el telefono se encuentra escrito como sea', () => {
  assertEquals(nombres('600 666 777'), ['Lucía Fernández']);
  assertEquals(nombres('+34 600 666 777'), ['Lucía Fernández']);
  assertEquals(nombres('600-111'), ['María Lucía Soto']);
  assertEquals(nombres('34600111222'), ['María Lucía Soto']);
});

Deno.test('un telefono con espacios no se trata como palabras sueltas', () => {
  assertEquals(prepararConsulta('600 666 777').telefono, '600 666 777');
  assertEquals(prepararConsulta('600 666 777').palabras, []);
  assertEquals(nombres('600 999'), []);
});

Deno.test('varias palabras se combinan y da igual el orden', () => {
  assertEquals(nombres('garcia marta'), ['Marta García']);
  assertEquals(nombres('marta lopez'), []);
});

Deno.test('mezcla nombre y telefono', () => {
  assertEquals(nombres('lucia 666'), ['Lucía Fernández']);
});

Deno.test('tambien busca en el correo y en las etiquetas', () => {
  assertEquals(nombres('msoto'), ['María Lucía Soto']);
  assertEquals(nombres('barba'), ['Adrián Crespo']);
});

Deno.test('primero quien empieza por lo escrito', () => {
  assertEquals(nombres('mar'), ['María Lucía Soto', 'Marta García']);
  assertEquals(nombres('luc'), ['Lucía Fernández', 'María Lucía Soto']);
});

Deno.test('sin consulta devuelve la lista tal cual', () => {
  assertEquals(nombres('   ').length, 4);
  assertEquals(puntuar(indexar(gente[0]), prepararConsulta('')), 0);
});
