import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { errorDeGrupo, horarioIntegrante } from './grupo.ts';

const FIN = new Date('2026-11-06T13:00:00');
const hora = (d: Date) => d.toTimeString().slice(0, 5);

Deno.test('se cuenta hacia atras desde la hora objetivo', () => {
  const r = horarioIntegrante({ duracion_min: 60, desfase_antes_fin_min: 0 }, FIN);
  assertEquals([hora(r.inicio), hora(r.fin)], ['12:00', '13:00']);
});

Deno.test('quien tiene que estar lista antes acaba antes', () => {
  const r = horarioIntegrante({ duracion_min: 45, desfase_antes_fin_min: 15 }, FIN);
  assertEquals([hora(r.inicio), hora(r.fin)], ['12:00', '12:45']);
});

Deno.test('errores que se pueden corregir, con quien falla', () => {
  assertEquals(errorDeGrupo(' ', [{}]), 'Ponle un nombre al grupo.');
  assertEquals(errorDeGrupo('Boda', []), 'Añade al menos una persona.');
  assertEquals(errorDeGrupo('Boda', [{ nombre: 'Novia' }]), 'Novia necesita servicio y profesional.');
  assertEquals(
    errorDeGrupo('Boda', [{ nombre: '', servicio_id: 's', profesional_id: 'p', duracion_min: 0 }]),
    'La persona 1 necesita una duración.',
  );
  assertEquals(errorDeGrupo('Boda', [{ servicio_id: 's', profesional_id: 'p', duracion_min: 30 }]), null);
});
