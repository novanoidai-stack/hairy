import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { triaje } from './triaje.ts';

Deno.test('reconoce de que va', () => {
  assertEquals(triaje(['Quería reservar cita el jueves']), 'Cita');
  assertEquals(triaje(['¿Cuánto cuesta un balayage?']), 'Precio');
  assertEquals(triaje(['Es urgente, por favor']), 'Urgente');
  assertEquals(triaje(['Tengo una queja del corte']), 'Queja');
});

Deno.test('no se confunde con palabras que contienen otras', () => {
  assertEquals(triaje(['Vuelvo de la playa y estoy normal']), null);
  assertEquals(triaje(['Ya te digo']), null);
});

Deno.test('sin texto no dice nada', () => {
  assertEquals(triaje([]), null);
});
