import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { enBarberia, local } from './local.ts';
import { fijarPerfil, perfilPorDefecto } from './perfil.ts';

Deno.test('local: en una barberia el salon es la barberia, con lo que lleva pegado', () => {
  const casos: [string, string][] = [
    ['Horario del salón', 'Horario de la barbería'],
    ['El salón abre a las 10:00', 'La barbería abre a las 10:00'],
    ['Vuelve al salón', 'Vuelve a la barbería'],
    ['Agenda de todo el salón', 'Agenda de toda la barbería'],
    ['Todo tu salón', 'Toda tu barbería'],
    ['El salón está cerrado ese día', 'La barbería está cerrada ese día'],
    ['Salón cerrado: ', 'Barbería cerrada: '],
    ['Tu salón está listo', 'Tu barbería está lista'],
    ['El salón ha cerrado', 'La barbería ha cerrado'],
    ['Tu cuenta no tiene un salón asignado.', 'Tu cuenta no tiene una barbería asignada.'],
    ['Salones encontrados', 'Barberías encontradas'],
    ['Ya son del salón', 'Ya son de la barbería'],
    ['Pídeselo a quien gestiona este salón.', 'Pídeselo a quien gestiona esta barbería.'],
    ['Al siguiente salón', 'A la siguiente barbería'],
  ];
  for (const [de, a] of casos) assertEquals(enBarberia(de), a);
});

Deno.test('local: no toca lo que no es el sitio', () => {
  for (const t of ['/(tabs)/salon', 'salon_trato_puntuacion', 'Corte y barba', 'nombre@salon.com', '']) assertEquals(enBarberia(t), t);
});

Deno.test('local: solo cambia en una barberia, y nunca lo que ha escrito una persona', () => {
  const nombre = 'Salón Ana';
  try {
    fijarPerfil(perfilPorDefecto('barberia'));
    assertEquals(local('Datos del salón'), 'Datos de la barbería');
    assertEquals(local`${nombre} ya no está en el salón`, 'Salón Ana ya no está en la barbería');
    fijarPerfil(perfilPorDefecto('peluqueria'));
    assertEquals(local('Datos del salón'), 'Datos del salón');
    assertEquals(local`${nombre} ya no está en el salón`, 'Salón Ana ya no está en el salón');
  } finally {
    fijarPerfil(perfilPorDefecto('peluqueria'));
  }
});
