import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  buscarClientas,
  buscarServicios,
  clientasRecientes,
  coincideExacto,
  datosDeNuevaClienta,
  normalizar,
  serviciosHabituales,
} from './buscadorCita.ts';

const CLIENTAS = [
  { nombre: 'Ana García', telefono: '+34 612 345 678' },
  { nombre: 'Anabel Ruiz', telefono: '699111222' },
  { nombre: 'María Ana Soler', telefono: null },
  { nombre: 'Lucía Martín', telefono: '+34600000000' },
];

const nombres = (l: Array<{ nombre?: string | null }>) => l.map((x) => x.nombre);

Deno.test('normalizar quita tildes y mayusculas', () => {
  assertEquals(normalizar('  Lucía  '), 'lucia');
  assertEquals(normalizar(null), '');
});

Deno.test('el orden de las palabras no importa', () => {
  assertEquals(nombres(buscarClientas(CLIENTAS, 'garcia ana')), ['Ana García']);
});

Deno.test('las tildes no importan', () => {
  assertEquals(nombres(buscarClientas(CLIENTAS, 'lucia')), ['Lucía Martín']);
});

Deno.test('primero quien empieza asi, luego quien lo lleva dentro', () => {
  assertEquals(nombres(buscarClientas(CLIENTAS, 'ana')), ['Ana García', 'Anabel Ruiz', 'María Ana Soler']);
});

Deno.test('un telefono con espacios se encuentra (H-2.6)', () => {
  assertEquals(nombres(buscarClientas(CLIENTAS, '612 345')), ['Ana García']);
  assertEquals(nombres(buscarClientas(CLIENTAS, '612345678')), ['Ana García']);
});

Deno.test('con prefijo o sin el da igual', () => {
  assertEquals(nombres(buscarClientas(CLIENTAS, '+34 699 111')), ['Anabel Ruiz']);
  assertEquals(nombres(buscarClientas(CLIENTAS, '600000000')), ['Lucía Martín']);
});

Deno.test('dos cifras no bastan para buscar por telefono', () => {
  assertEquals(buscarClientas(CLIENTAS, '61'), []);
});

Deno.test('sin texto devuelve el principio de la lista, con tope', () => {
  assertEquals(buscarClientas(CLIENTAS, '', 2).length, 2);
});

Deno.test('los servicios casan igual', () => {
  const s = [{ nombre: 'Corte mujer' }, { nombre: 'Mechas balayage' }, { nombre: 'Corte caballero' }];
  assertEquals(nombres(buscarServicios(s, 'balayage')), ['Mechas balayage']);
  assertEquals(nombres(buscarServicios(s, 'corte')), ['Corte caballero', 'Corte mujer']);
  assertEquals(buscarServicios(s, 'zzz'), []);
});

Deno.test('coincide exacto para no ofrecer crear a quien ya existe', () => {
  assert(coincideExacto(CLIENTAS, 'ana garcia'));
  assertEquals(coincideExacto(CLIENTAS, 'ana'), false);
  assertEquals(coincideExacto(CLIENTAS, ''), false);
});

Deno.test('crear en el sitio reparte nombre y telefono', () => {
  assertEquals(datosDeNuevaClienta('Marta Ruiz'), { nombre: 'Marta Ruiz', telefono: '' });
  assertEquals(datosDeNuevaClienta('612 345 678'), { nombre: '', telefono: '612 345 678' });
  assertEquals(datosDeNuevaClienta('Marta 612'), { nombre: 'Marta 612', telefono: '' });
});

Deno.test('habituales: lo mas repetido y, a igualdad, lo mas reciente', () => {
  const h = [
    { servicio_id: 'corte' },
    { servicio_id: 'color' },
    { servicio_id: 'color' },
    { servicio_id: 'peinado' },
    { servicio_id: null },
  ];
  assertEquals(serviciosHabituales(h), ['color', 'corte', 'peinado']);
  assertEquals(serviciosHabituales(h, 1), ['color']);
  assertEquals(serviciosHabituales([]), []);
});

Deno.test('recientes sin repetir y con tope', () => {
  assertEquals(clientasRecientes(['a', 'b', 'a', null, 'c'], 2), ['a', 'b']);
});
