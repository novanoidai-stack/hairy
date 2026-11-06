import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { repartirCarriles } from './carriles.ts';
import { cita, fase, tinte } from './fixturesAgenda.ts';

const MIN = 60000;

Deno.test('citas seguidas: un solo carril', () => {
  const r = repartirCarriles([cita('a', '10:00', '10:30'), cita('b', '10:30', '11:00')]);
  assertEquals(r.get('a')?.carriles, 1);
  assertEquals(r.get('b')?.carriles, 1);
});

Deno.test('solape forzado: dos citas a la vez van lado a lado', () => {
  const r = repartirCarriles([
    cita('a', '10:00', '11:00'),
    cita('b', '10:30', '11:30', { solape_forzado: true }),
  ]);
  assertEquals(r.get('a')?.carriles, 2);
  assertEquals(r.get('b')?.carril, 1);
});

Deno.test('el reparto se cierra por grupos: lo que no se solapa recupera el ancho', () => {
  const r = repartirCarriles([
    cita('a', '10:00', '11:00'),
    cita('b', '10:15', '11:00'),
    cita('c', '12:00', '13:00'),
  ]);
  assertEquals(r.get('c')?.carriles, 1);
});

Deno.test('cancelada visible: no parte la columna', () => {
  const r = repartirCarriles([
    cita('viva', '10:00', '11:00'),
    cita('muerta', '10:00', '11:00', { estado: 'cancelada' }),
  ]);
  assertEquals(r.get('viva')?.carriles, 1);
  assertEquals(r.get('muerta')?.muerta, true);
});

Deno.test('no vino: su hueco esta libre, tampoco parte la columna', () => {
  const r = repartirCarriles([
    cita('viva', '10:00', '11:00'),
    cita('novino', '10:00', '11:00', { estado: 'no_presentada' }),
  ]);
  assertEquals(r.get('viva')?.carriles, 1);
});

Deno.test('cita dentro de un reposo: se anida y no abre carril', () => {
  const r = repartirCarriles([
    tinte('host', '10:00', '10:30', '11:30', '12:00'),
    cita('dentro', '10:40', '11:10'),
  ]);
  assertEquals(r.get('dentro')?.anidada, true);
  assertEquals(r.get('dentro')?.hostId, 'host');
  assertEquals(r.get('host')?.carriles, 1);
  assertEquals(r.get('dentro')?.desbordaMin, 0);
});

Deno.test('dos citas a la vez en el mismo reposo: sub-carriles lado a lado', () => {
  const r = repartirCarriles([
    tinte('host', '10:00', '10:30', '11:30', '12:00'),
    cita('x', '10:40', '11:10'),
    cita('y', '10:50', '11:20'),
  ]);
  assertEquals(r.get('x')?.subCarriles, 2);
  assertEquals(r.get('x')?.subCarril, 0);
  assertEquals(r.get('y')?.subCarril, 1);
});

Deno.test('dos citas seguidas en el mismo reposo: comparten sub-carril', () => {
  const r = repartirCarriles([
    tinte('host', '10:00', '10:30', '11:30', '12:00'),
    cita('x', '10:30', '10:50'),
    cita('y', '10:50', '11:10'),
  ]);
  assertEquals(r.get('x')?.subCarriles, 1);
  assertEquals(r.get('y')?.subCarril, 0);
});

Deno.test('cita que se sale del reposo: sigue dentro y dice cuanto se pasa', () => {
  const r = repartirCarriles([
    tinte('host', '10:00', '10:30', '11:00', '11:30'),
    cita('dentro', '10:40', '11:20'),
  ]);
  assertEquals(r.get('dentro')?.anidada, true);
  assertEquals(r.get('dentro')?.desbordaMin, 20);
});

Deno.test('empezar un minuto antes del reposo no la manda a la derecha', () => {
  const r = repartirCarriles([
    tinte('host', '10:00', '10:30', '11:30', '12:00'),
    cita('dentro', '10:29', '11:00'),
  ]);
  assertEquals(r.get('dentro')?.anidada, true);
  assertEquals(r.get('host')?.carriles, 1);
});

Deno.test('una cita que solo roza el reposo no se anida', () => {
  const r = repartirCarriles([
    tinte('host', '10:00', '10:30', '11:30', '12:00'),
    cita('roza', '09:00', '10:35'),
  ]);
  assertEquals(r.get('roza')?.anidada, false);
});

Deno.test('segundo reposo: la cita tambien se anida ahi (antes partia la columna)', () => {
  const host = tinte('host', '10:00', '10:30', '11:00', '12:00', {
    cita_fases: [
      fase(1, 'activa', '10:00', '10:30'),
      fase(2, 'reposo', '10:30', '11:00'),
      fase(3, 'activa', '11:00', '11:15'),
      fase(4, 'reposo', '11:15', '11:45'),
      fase(5, 'activa', '11:45', '12:00'),
    ],
  });
  const r = repartirCarriles([host, cita('dentro', '11:20', '11:40')]);
  assertEquals(r.get('dentro')?.anidada, true);
  assertEquals(r.get('host')?.carriles, 1);
});

Deno.test('una cancelada no puede alojar a nadie en su reposo', () => {
  const r = repartirCarriles([
    tinte('host', '10:00', '10:30', '11:30', '12:00', { estado: 'cancelada' }),
    cita('dentro', '10:40', '11:10'),
  ]);
  assertEquals(r.get('dentro')?.anidada, false);
});

Deno.test('tintes entrelazados: uno aloja al otro y no al reves', () => {
  const r = repartirCarriles([
    tinte('a', '10:00', '10:30', '11:10', '11:30'),
    tinte('b', '10:30', '11:00', '11:40', '12:00'),
  ]);
  assertEquals(r.get('b')?.anidada, true);
  assertEquals(r.get('a')?.anidada, false);
});

Deno.test('duracion cero: no revienta y dos a la misma hora no se montan con minimo visual', () => {
  const sin = repartirCarriles([cita('a', '10:00', '10:00'), cita('b', '10:00', '10:00')]);
  assertEquals(sin.get('a')?.carriles, 1);
  const con = repartirCarriles(
    [cita('a', '10:00', '10:00'), cita('b', '10:00', '10:00')],
    { minVisualMs: 10 * MIN },
  );
  assertEquals(con.get('a')?.carriles, 2);
});

Deno.test('5 minutos seguida de otra: con minimo visual no se pisan en pantalla', () => {
  const citas = [cita('corta', '10:00', '10:05'), cita('sig', '10:05', '10:30')];
  assertEquals(repartirCarriles(citas).get('corta')?.carriles, 1);
  assertEquals(repartirCarriles(citas, { minVisualMs: 10 * MIN }).get('corta')?.carriles, 2);
});
