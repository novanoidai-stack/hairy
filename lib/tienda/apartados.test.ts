// Ejecutar: deno test --no-check --sloppy-imports lib/tienda/apartados.test.ts
import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  avisosDeApartados, coincide, conApartado, cuandoCorto, cuandoEs, importeDe, porQueNoEspera, quedaPara, queEs, repartir, type Apartado,
} from './apartados.ts';

// Martes 22 de diciembre de 2026, a las 12:00 del reloj de quien mira.
const AHORA = new Date(2026, 11, 22, 12, 0).getTime();
const en = (dia: number, hora = 20) => new Date(2026, 11, dia, hora, 0).toISOString();
const uno = (x: Partial<Apartado>): Apartado => ({
  id: 'a', codigo: 'K7TM', producto: 'Dragón de brasas', producto_id: 'p1', precio_cents: 1200, unidades: 1,
  hasta: en(23), estado: 'apartado', nombre: 'Dani Prueba', telefono: '600 11 22 33', cliente_id: null, ...x,
});

Deno.test('hasta cuando, como se dice en voz alta', () => {
  assertEquals(cuandoEs(en(22), AHORA), 'hoy a las 20:00');
  assertEquals(cuandoEs(en(23), AHORA), 'mañana a las 20:00');
  assertEquals(cuandoEs(en(25), AHORA), 'el viernes a las 20:00');
  assertEquals(cuandoEs(en(29), AHORA), 'el 29 de diciembre a las 20:00');
  assertEquals(cuandoEs(en(21), AHORA), 'ayer a las 20:00');
  assertEquals(cuandoEs(en(18), AHORA), 'el 18 de diciembre a las 20:00');
  // A medianoche cambia el dia aunque falten dos horas.
  assertEquals(cuandoEs(en(23, 1), new Date(2026, 11, 22, 23, 30).getTime()), 'mañana a las 01:00');
});

Deno.test('en la columna, corto', () => {
  assertEquals(cuandoCorto(en(22), AHORA), 'hoy, 20:00');
  assertEquals(cuandoCorto(en(23), AHORA), 'mañana');
  assertEquals(cuandoCorto(en(25), AHORA), 'el vie 25');
});

Deno.test('los que caducan hoy, primero; los ya caducados, fuera', () => {
  const r = repartir(
    [uno({ id: 'pasado', hasta: en(24) }), uno({ id: 'hoy', hasta: en(22) }), uno({ id: 'ya', hasta: en(22, 11) }), uno({ id: 'manana' })],
    [uno({ id: 'viejo', estado: 'vendido', cuando: en(21) }), uno({ id: 'sin-barrer', estado: 'apartado', hasta: en(20), cuando: en(20) })],
    AHORA,
  );
  assertEquals(r.esperan.map((a) => a.id), ['hoy', 'manana', 'pasado']);
  assertEquals(r.hoy, 1);
  assertEquals(r.cerrados.map((a) => [a.id, a.estado]), [['ya', 'caducado'], ['viejo', 'vendido'], ['sin-barrer', 'caducado']]);
});

Deno.test('el codigo se encuentra como lo diga la persona', () => {
  for (const t of ['K7TM', 'k7tm', ' k7 tm ', 'k7-tm', 'K7', 'k']) assert(coincide(uno({}), t), t);
  assert(!coincide(uno({}), 'K7TX'));
  assert(!coincide(uno({}), '7TM'));
});

Deno.test('y tambien por el nombre, por lo que se lleva o por el movil', () => {
  for (const t of ['dani', 'Prueba', 'dragon', 'dani dragon', '600112233', '2233', '']) assert(coincide(uno({}), t), t);
  assert(!coincide(uno({}), 'leo'));
  assert(!coincide(uno({ telefono: null }), '600112233'));
});

Deno.test('de uno cerrado se dice que paso', () => {
  assertEquals(porQueNoEspera(uno({ estado: 'vendido', cuando: en(22, 10) }), AHORA), 'Ya se cobró hoy a las 10:00.');
  assertEquals(porQueNoEspera(uno({ estado: 'soltado', cuando: en(21) }), AHORA), 'Se soltó ayer a las 20:00.');
  assertEquals(porQueNoEspera(uno({ estado: 'caducado', hasta: en(21) }), AHORA), 'Caducó ayer a las 20:00.');
});

Deno.test('uno caducado no se guarda otra vez si ya es de otra persona', () => {
  const mio = uno({ id: 'mio', estado: 'caducado', hasta: en(21) });
  const suyo = uno({ id: 'suyo' });
  assert(quedaPara(mio, 1, []));
  assert(!quedaPara(mio, 1, [suyo]));
  assert(quedaPara(mio, 2, [suyo]));
  assert(!quedaPara(mio, 0, []));
  assert(quedaPara(mio, 1, [uno({ id: 'otro', producto_id: 'p2' })]));
  assert(quedaPara(mio, null, [suyo]), 'sin saber lo que hay, decide quien esta delante');
});

Deno.test('uno cambiado se mueve de lista al momento, y no sale dos veces', () => {
  const panel = { apartados: [uno({ id: 'x' }), uno({ id: 'y' })], ultimos: [uno({ id: 'z', estado: 'caducado' })], en_la_web: 4 };
  const cobrado = conApartado(panel, uno({ id: 'x', estado: 'vendido' }));
  assertEquals([cobrado.apartados.map((a) => a.id), cobrado.ultimos.map((a) => a.id), cobrado.en_la_web], [['y'], ['x', 'z'], 4]);
  const otroDia = conApartado(panel, uno({ id: 'z', hasta: en(24) }));
  assertEquals([otroDia.apartados.map((a) => a.id), otroDia.ultimos.length], [['x', 'y', 'z'], 0]);
});

Deno.test('cuantos y cuanto', () => {
  assertEquals(queEs(uno({ unidades: 2 })), '2 × Dragón de brasas');
  assertEquals(queEs(uno({})), 'Dragón de brasas');
  assertEquals(importeDe(uno({ unidades: 3 })), 3600);
});

const nuevo = (id: string, nombre: string | null = 'Dani Prueba', hasta = en(23)) => ({ id, producto: 'Dragón de brasas', nombre, creado_en: en(22, 11), hasta });

Deno.test('campana: uno por apartado nuevo, y lleva a el', () => {
  const [a] = avisosDeApartados([nuevo('x')], new Set(), AHORA);
  assertEquals(a.titulo, 'Dani Prueba ha apartado Dragón de brasas');
  assertEquals(a.subtitulo, 'Guárdalo hasta mañana a las 20:00');
  assertEquals(a.ruta, '/(tabs)/inventario?apartado=x');
  assertEquals(avisosDeApartados([nuevo('y', null)], new Set(), AHORA)[0].titulo, 'Alguien ha apartado Dragón de brasas');
  assertEquals(avisosDeApartados([{ ...nuevo('z'), unidades: 2 }], new Set(), AHORA)[0].titulo, 'Dani Prueba ha apartado 2 × Dragón de brasas');
});

Deno.test('campana: visto o caducado, deja de avisar', () => {
  assertEquals(avisosDeApartados([nuevo('x'), nuevo('y')], new Set(['x']), AHORA).map((i) => i.id), ['apartado:y']);
  assertEquals(avisosDeApartados([nuevo('x', 'Dani', en(22, 11))], new Set(), AHORA), []);
});

Deno.test('campana: cada uno cuenta, aunque sean muchos', () => {
  const muchos = Array.from({ length: 9 }, (_, i) => nuevo(String(i)));
  assertEquals(avisosDeApartados(muchos, new Set(), AHORA).map((i) => i.ruta), muchos.map((a) => `/(tabs)/inventario?apartado=${a.id}`));
});
