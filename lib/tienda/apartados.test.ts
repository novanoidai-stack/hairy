// Ejecutar: deno test --no-check --sloppy-imports lib/tienda/apartados.test.ts
import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  apartadasDe, avisoAlVender, avisosDeApartados, cobradoPero, coincide, conApartado, cuandoCorto, cuandoEs, hayPara, importeDe, llevadas, loQueQueda,
  porQueNoEspera, queEs, queFueDe, repartir, trasCobrar, vuelveALaVenta, type Apartado,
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

Deno.test('uno que espera, y se ha vendido en caja', () => {
  assert(hayPara(uno({ en_stock: 1 }), []));
  assert(!hayPara(uno({ en_stock: 0 }), []));
  assert(!hayPara(uno({ unidades: 2, en_stock: 1 }), []));
  // Lo que esperen otros no le quita lo suyo.
  assert(hayPara(uno({ en_stock: 1 }), [uno({ id: 'otro' })]));
  assert(hayPara(uno({ en_stock: null }), []), 'sin la cuenta en Stock, decide quien lo tiene delante');
  assertEquals([0, 1, 2].map((n) => loQueQueda(uno({ en_stock: n }))), ['Ya no queda', 'Solo queda 1', 'Solo quedan 2']);
});

Deno.test('al vender en el local lo que otra persona tiene apartado, se dice', () => {
  const dani = uno({ en_stock: 1 });
  assertEquals(avisoAlVender('p1', 1, [dani], AHORA), 'Dani Prueba lo tiene apartado hasta mañana a las 20:00, y solo hay 1.');
  assertEquals(avisoAlVender('p1', 1, [uno({ en_stock: 0, nombre: null })], AHORA), 'Alguien lo tiene apartado hasta mañana a las 20:00, y no queda ninguno.');
  assertEquals(avisoAlVender('p1', 2, [uno({ en_stock: 3, unidades: 2 })], AHORA), 'Dani Prueba tiene 2 apartados hasta mañana a las 20:00, y solo hay 3.');
  assertEquals(avisoAlVender('p1', 1, [uno({ en_stock: 3, unidades: 2 }), uno({ id: 'b', en_stock: 3 })], AHORA), 'Hay 3 y 3 están apartados en la web.');
  // Si hay para todos, es otro producto, ya ha caducado, es justo el que se cobra o no se lleva la cuenta: nada.
  assertEquals(avisoAlVender('p1', 1, [uno({ en_stock: 2 })], AHORA), null);
  assertEquals(avisoAlVender('p2', 1, [dani], AHORA), null);
  assertEquals(avisoAlVender('p1', 1, [uno({ en_stock: 1, hasta: en(21) })], AHORA), null);
  assertEquals(avisoAlVender('p1', 1, [dani], AHORA, 'a'), null);
  assertEquals(avisoAlVender('p1', 1, [uno({ en_stock: null })], AHORA), null);
  assertEquals(avisoAlVender('p1', 1, [], AHORA), null);
});

Deno.test('uno caducado no se guarda otra vez si ya es de otra persona', () => {
  const mio = (en_stock: number | null) => uno({ id: 'mio', estado: 'caducado', hasta: en(21), en_stock });
  const suyo = uno({ id: 'suyo' });
  assert(hayPara(mio(1), []));
  assert(!hayPara(mio(1), [suyo]));
  assert(hayPara(mio(2), [suyo]));
  assert(!hayPara(mio(0), []));
  assert(hayPara(mio(1), [uno({ id: 'otro', producto_id: 'p2' })]));
  assert(hayPara(mio(null), [suyo]));
});

Deno.test('uno que caduca con la pagina abierta sigue siendo suyo si nadie mas lo tiene', () => {
  const { cerrados, esperan } = repartir([uno({ hasta: en(22, 11), en_stock: 1, a_la_venta: true })], [], AHORA);
  assertEquals([cerrados[0].estado, hayPara(cerrados[0], esperan)], ['caducado', true]);
});

Deno.test('de uno caducado solo se dice que sigue a la venta si es verdad', () => {
  const de = (x: Partial<Apartado>, hay: boolean) => queFueDe(uno({ estado: 'caducado', en_stock: 1, a_la_venta: true, ...x }), hay);
  assertEquals(de({}, true), 'Está otra vez a la venta y sigue libre.');
  assertEquals(de({ a_la_venta: false }, true), 'Ya no está en la web, pero aún te queda.');
  assertEquals(de({ en_stock: 0 }, false), 'Ya no queda: se vendió o lo ha apartado otra persona.');
  assertEquals(de({ a_la_venta: false }, false), 'Ya no queda: se vendió o lo ha apartado otra persona.');
  assertEquals(de({ en_stock: null }, true), '');
});

Deno.test('soltarlo no lo pone a la venta si se vendio, si es para otro, si esta de baja o si no se sabe', () => {
  const suyo = uno({ en_stock: 1, a_la_venta: true });
  assert(vuelveALaVenta(suyo, [suyo]));
  assert(!vuelveALaVenta(suyo, [suyo, uno({ id: 'b' })]));
  assert(!vuelveALaVenta(uno({ en_stock: 0, a_la_venta: true }), []));
  assert(!vuelveALaVenta(uno({ en_stock: 1, a_la_venta: false }), []));
  assert(!vuelveALaVenta(uno({}), []));
});

Deno.test('lo que hay apartado de un producto: solo lo que aun se guarda', () => {
  const todos = [uno({ unidades: 2 }), uno({ id: 'b' }), uno({ id: 'c', hasta: en(21) }), uno({ id: 'd', producto_id: 'p2' })];
  assertEquals([apartadasDe('p1', todos, AHORA), apartadasDe('p3', todos, AHORA)], [3, 0]);
});

Deno.test('lo que se ha llevado es lo que hay en el cobro, no lo que aparto', () => {
  const linea = (ref_id: string | null, cantidad: number) => ({ ref_id, cantidad });
  assertEquals(llevadas([linea('p1', 1), linea('p9', 4)], 'p1'), 1);
  assertEquals(llevadas([linea('p1', 1), linea('p1', 2)], 'p1'), 3);
  assertEquals(llevadas([linea('p9', 1), linea(null, 1)], 'p1'), 0);
  assertEquals(llevadas([], 'p1'), null, 'sin permiso para verlas no se sabe');
  assertEquals(llevadas([linea('p9', 1)], null), null);
});

Deno.test('al volver de cobrar se dice lo que se ha llevado', () => {
  const dos = uno({ unidades: 2 });
  assertEquals(trasCobrar(dos, 2), 'Cobrado: 2 × Dragón de brasas, de Dani Prueba.');
  assertEquals(trasCobrar(dos, null), 'Cobrado: 2 × Dragón de brasas, de Dani Prueba.');
  assertEquals(trasCobrar(dos, 1), 'Cobrado. Había apartado 2 y se ha llevado 1.');
  assertEquals(trasCobrar(dos, 3), 'Cobrado: 3 × Dragón de brasas, de Dani Prueba.');
  assertEquals(trasCobrar(uno({ nombre: null }), 0), 'Cobrado, pero sin Dragón de brasas: sigue apartado.');
});

Deno.test('pase lo que pase con el apartado, lo primero es que esta cobrado', () => {
  for (const codigo of ['red', 'soltado', 'vendido', 'apartado', 'cobro', 'cualquiera']) assert(cobradoPero(codigo).startsWith('Cobrado'), codigo);
  assert(cobradoPero('vendido').includes('anula uno'));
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
