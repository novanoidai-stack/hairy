import { assertEquals, assertMatch } from 'jsr:@std/assert@0.224.0';
import { cuando, fraseDeError, loQueQueda, textoMovimiento } from './textos.ts';

const mov = (motivo: string, nota: string | null = null) => ({ fichas: 10, motivo, cuando: '2026-12-22T10:00:00Z', nota });

Deno.test('cada motivo que admite la base de datos tiene su texto', () => {
  // La lista del CHECK de club_movimientos.
  const motivos = ['cobro', 'tienda', 'reserva', 'bienvenida', 'amigo', 'amigo_nuevo', 'codigo', 'mesa', 'cartas', 'sobre',
    'canje', 'canje_devuelto', 'caducidad', 'anulacion', 'ajuste', 'fusion'];
  const sql = Deno.readTextFileSync(new URL('../../supabase/migrations/20261222200000_club_de_fichas.sql', import.meta.url));
  const check = /motivo text not null check \(motivo in \(([^)]+)\)/.exec(sql)?.[1] ?? '';
  assertEquals([...check.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]), motivos);
  for (const m of motivos) assertEquals(textoMovimiento(mov(m)) === 'Otro motivo', false, m);
});

Deno.test('un canje dice por que, y uno a mano lleva el motivo que se escribio', () => {
  assertEquals(textoMovimiento(mov('canje', 'Una bebida')), 'Cambió por «Una bebida»');
  assertEquals(textoMovimiento(mov('canje_devuelto', 'Una bebida')), 'Devueltas de «Una bebida»');
  assertEquals(textoMovimiento(mov('ajuste', 'Se le olvidó apuntar la visita')), 'Se le olvidó apuntar la visita');
});

Deno.test('cuando caduca', () => {
  const ahora = new Date(2026, 11, 22, 18, 0);
  assertEquals(cuando(new Date(2026, 11, 22, 23, 59).toISOString(), ahora), 'hoy');
  assertEquals(cuando(new Date(2026, 11, 23, 0, 5).toISOString(), ahora), 'mañana');
  assertEquals(cuando(new Date(2026, 11, 28, 12, 0).toISOString(), ahora), 'el 28 de diciembre');
  assertEquals(cuando(new Date(2027, 0, 3, 12, 0).toISOString(), ahora), 'el 3 de enero de 2027');
});

Deno.test('lo que queda de un codigo', () => {
  const ahora = new Date('2026-12-22T10:00:00Z');
  const en = (min: number) => new Date(ahora.getTime() + min * 60_000).toISOString();
  assertEquals(loQueQueda(en(-1), ahora), null);
  assertEquals(loQueQueda(en(1), ahora), 'Queda 1 min');
  assertEquals(loQueQueda(en(45), ahora), 'Quedan 45 min');
  assertEquals(loQueQueda(en(60), ahora), 'Queda 1 h');
  assertEquals(loQueQueda(en(200), ahora), 'Quedan 3 h 20 min');
  assertEquals(loQueQueda(en(19 * 60 + 3), ahora), 'Quedan 19 h');
  assertEquals(loQueQueda(en(60 * 24 * 5), ahora), 'Quedan 5 días');
});

Deno.test('los errores dicen que hacer, y uno desconocido no ensena su codigo', () => {
  assertMatch(fraseDeError('ajustes', 'sin_cartas'), /pon antes una carta/);
  assertMatch(fraseDeError('socio', 'solo_gestor'), /quien lleva el negocio/);
  assertEquals(fraseDeError('carta', 'algo_raro'), 'No se ha podido guardar. Prueba otra vez.');
});
