import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { leerColorAgenda, tonosEnUso, tonosPorServicio } from './colorCita.ts';

Deno.test('color: manda la categoria que ha puesto el salon', () => {
  const t = tonosPorServicio([{ id: 's', nombre: 'Corte', categoria_id: 'c' }], [{ id: 'c', nombre: 'Cortes de autor', color: 'teal' }]);
  assertEquals(t.get('s'), { color: 'teal', nombre: 'Cortes de autor' });
});

Deno.test('color: sin categorias se reconoce por el nombre, con y sin tildes', () => {
  const de = (nombre: string) => tonosPorServicio([{ id: 's', nombre }], []).get('s')?.nombre;
  assertEquals(de('Mechas Balayage + Matiz'), 'Color y mechas');
  assertEquals(de('Corte y color'), 'Color y mechas');
  assertEquals(de('Corte de barba'), 'Barba');
  assertEquals(de('Uñas semipermanentes'), 'Uñas');
  assertEquals(de('Corte señora'), 'Corte');
  assertEquals(de('Lavado y peinado'), 'Peinado');
  assertEquals(de('Consulta'), undefined);
});

Deno.test('color: la leyenda no repite y solo lleva lo que hay', () => {
  const t = tonosPorServicio([{ id: 'a', nombre: 'Corte' }, { id: 'b', nombre: 'Corte niño' }, { id: 'c', nombre: 'Tinte' }], []);
  assertEquals(tonosEnUso([{ servicio_id: 'a' }, { servicio_id: 'b' }, { servicio_id: null }], t).map((x) => x.nombre), ['Corte']);
});

Deno.test('color: un valor raro guardado no deja la agenda sin color', () => {
  assertEquals(leerColorAgenda('loquesea'), 'servicio');
  assertEquals(leerColorAgenda('ninguno'), 'ninguno');
});
