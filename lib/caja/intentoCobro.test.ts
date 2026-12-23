import { assert, assertEquals, assertMatch } from 'jsr:@std/assert@0.224.0';
import {
  aTiempo, avanzar, citasCobradas, cobroPara, cobrosHechos, cuentas, loQuePasa, nadaCobrado, parte, poneLaTarjeta, quedaPorMandar, redondo,
  repartirTicket, SIN_RED, sinRespuesta, type Intento, type Llamada, type PuertosDeCobro,
} from './intentoCobro.ts';

const corte = { message: 'TypeError: Failed to fetch', code: '' };
const no = (codigo: string) => ({ message: codigo, code: 'P0001' });
// Los importes llevan el espacio duro antes del simbolo.
const llano = (t: string) => t.replace(/\u00a0/g, ' ');

/**
 * Un servidor de mentira: cobra cada cita una vez y puede perder la respuesta de las que se le digan. La tarjeta paga de
 * cada una como mucho lo que `vale`, sin la propina.
 */
function servidor(o: {
  pierde?: string[]; noLlega?: string[]; rechaza?: Record<string, string>; deOtro?: string[]; tarjeta?: unknown[]; vale?: Record<string, number>;
} = {}) {
  const cobradas = new Map<string, string>((o.deOtro ?? []).map((id) => [id, `otro-${id}`]));
  const pierde = [...(o.pierde ?? [])];
  const noLlega = [...(o.noLlega ?? [])];
  const tarjeta = [...(o.tarjeta ?? [])];
  const pedidas: string[] = [];
  const descuentos: string[][] = [];
  const una = (lista: string[], id: string) => { const n = lista.indexOf(id); if (n >= 0) lista.splice(n, 1); return n >= 0; };
  const puertos: PuertosDeCobro = {
    llamar: (l: Llamada) => {
      const id = String(l.args.p_cita_id);
      pedidas.push(id);
      if (una(noLlega, id)) return Promise.reject(corte);
      if (o.rechaza?.[id]) return Promise.reject(no(o.rechaza[id]));
      if (cobradas.has(id)) return Promise.reject(no('cita_ya_cobrada'));
      cobradas.set(id, `k-${id}`);
      return una(pierde, id) ? Promise.reject(corte) : Promise.resolve(`k-${id}`);
    },
    cobroDe: (p) => Promise.resolve(cobradas.get(p.citaId ?? '') ?? null),
    descontarTarjeta: (cobroIds, cents) => {
      descuentos.push(cobroIds);
      const e = tarjeta.shift();
      const valen = cobroIds.reduce((s, k) => s + (o.vale?.[k.slice(2)] ?? cents), 0);
      return e ? Promise.reject(e) : Promise.resolve(Math.min(cents, valen));
    },
    frase: (e) => String((e as { message: string }).message),
  };
  return { puertos, pedidas, cobradas, descuentos };
}

const intento = (citas: Array<[string, number | null]>, tarjetaCents = 0): Intento => ({
  partes: citas.map(([id, cents]) => parte({ nombre: id, citaId: id, llamada: { rpc: 'crear_cobro_desde_cita', args: { p_cita_id: id } }, cents })),
  tarjeta: tarjetaCents > 0 ? { cents: tarjetaCents, aplicadoCents: 0, estado: 'pendiente', motivo: '' } : null,
});
const estados = (i: Intento) => i.partes.map((p) => p.estado);

Deno.test('todo bien: la primera sola, las demas despues, y nada que contar', async () => {
  const s = servidor();
  const r = await avanzar(intento([['corte', 1500], ['barba', 1000]]), s.puertos);
  assert(redondo(r));
  assertEquals(cobrosHechos(r), ['k-corte', 'k-barba']);
  assertEquals(s.pedidas, ['corte', 'barba']);
});

Deno.test('si la primera no entra, no se manda ninguna otra y el ticket se corrige', async () => {
  const s = servidor({ rechaza: { corte: 'cita_no_cobrable' } });
  const r = await avanzar(intento([['corte', 1500], ['barba', 1000]], 500), s.puertos);
  assert(nadaCobrado(r));
  assertEquals(s.pedidas, ['corte']);
  assertEquals([r.partes[0].motivo, r.tarjeta?.estado], ['cita_no_cobrable', 'pendiente']);
});

Deno.test('una de varias se corta: se dice cuanto falta, y repetir cobra solo esa', async () => {
  const s = servidor({ noLlega: ['barba'] });
  const r = await avanzar(intento([['corte', 1500], ['barba', 1000], ['cejas', 300]]), s.puertos);
  assertEquals(estados(r), ['cobrada', 'sin_respuesta', 'cobrada']);
  assert(!redondo(r) && !nadaCobrado(r) && quedaPorMandar(r));
  assertEquals(cuentas(r), { cobradoCents: 1800, faltaCents: 1000 });
  const v = loQuePasa(r, 'en efectivo');
  assertEquals([llano(v.titulo), llano(v.boton), v.salida], ['Falta cobrar 10 €', 'Cobrar 10 € en efectivo', 'Dejarlo para luego']);
  assertMatch(llano(v.texto), /^Ya se han cobrado 18 €\. De barba no ha llegado respuesta\./);
  assertEquals(citasCobradas(r), ['corte', 'cejas']);

  const otra = await avanzar(r, s.puertos);
  assert(redondo(otra));
  assertEquals(s.pedidas, ['corte', 'barba', 'cejas', 'barba']);
});

Deno.test('se cobro pero se perdio la respuesta: al repetir es la nuestra, con su cobro', async () => {
  const s = servidor({ pierde: ['corte'] });
  const r = await avanzar(intento([['corte', 1500]]), s.puertos);
  assertEquals(estados(r), ['sin_respuesta']);
  assert(!nadaCobrado(r));
  const v = loQuePasa(r, 'en efectivo');
  assertEquals([v.titulo, v.boton, v.salida], ['No ha llegado respuesta', 'Volver a probar', null]);
  assert(!/no se ha cobrado/i.test(v.texto));

  const otra = await avanzar(r, s.puertos);
  assert(redondo(otra));
  assertEquals(cobrosHechos(otra), ['k-corte']);
  assertEquals(s.cobradas.size, 1);
});

Deno.test('sin respuesta y luego un «no» claro: no se habia cobrado', async () => {
  const s = servidor({ noLlega: ['corte'], rechaza: { corte: 'cita_no_cobrable' } });
  const r = await avanzar(await avanzar(intento([['corte', 1500]]), s.puertos), s.puertos);
  assert(nadaCobrado(r));
});

Deno.test('sin respuesta y luego la sesion caducada: sigue sin saberse', async () => {
  const s = servidor({ pierde: ['corte'] });
  const r = await avanzar(intento([['corte', 1500]]), s.puertos);
  const otra = await avanzar(r, { ...s.puertos, llamar: () => Promise.reject({ message: 'JWT expired', code: 'PGRST303' }) });
  assertEquals(estados(otra), ['sin_respuesta']);
  assert(nadaCobrado(await avanzar(intento([['corte', 1500]]), { ...s.puertos, llamar: () => Promise.reject({ message: 'JWT expired', code: 'PGRST303' }) })));
});

Deno.test('sin red no ha salido nada: es un «no», salvo que ya hubiera dudas', async () => {
  const sinRed = { ...servidor().puertos, llamar: () => Promise.reject(SIN_RED) };
  const r = await avanzar(intento([['corte', 1500]]), sinRed);
  assert(nadaCobrado(r));
  assertEquals(r.partes[0].motivo, 'No hay conexión a internet.');
  const s = servidor({ pierde: ['corte'] });
  assertEquals(estados(await avanzar(await avanzar(intento([['corte', 1500]]), s.puertos), sinRed)), ['sin_respuesta']);
});

Deno.test('con vale, una repetida que ya esta cobrada no es la nuestra: esa habria devuelto su cobro', async () => {
  const s = servidor({ noLlega: ['corte'] });
  const i = intento([['corte', 1500]]);
  i.partes[0].llamada.rpc = 'club_cobrar_con_vale';
  const r = await avanzar(i, s.puertos);
  s.cobradas.set('corte', 'de-otro');
  assert(nadaCobrado(await avanzar(r, s.puertos)));
});

Deno.test('una llamada colgada no se espera para siempre', async () => {
  let e: unknown;
  await aTiempo(new Promise(() => {}), 5).catch((x) => { e = x; });
  assert(sinRespuesta(e));
  assertEquals(await aTiempo(Promise.resolve(7), 5), 7);
});

Deno.test('una ya la habia cobrado otra persona: no se pide su dinero', async () => {
  const s = servidor({ deOtro: ['barba'] });
  const r = await avanzar(intento([['corte', 1500], ['barba', 1000]]), s.puertos);
  assertEquals(estados(r), ['cobrada', 'de_otro']);
  assertEquals([cobrosHechos(r), citasCobradas(r)], [['k-corte'], ['corte', 'barba']]);
  assert(!redondo(r) && !quedaPorMandar(r));
  assertEquals(cuentas(r), { cobradoCents: 1500, faltaCents: 0 });
  assertEquals(llano(loQuePasa(r, 'en efectivo').texto), 'barba se cobró en otro sitio. Aquí se han cobrado 15 €: no pidas más.');
});

Deno.test('si la ya cobrada es la primera, que lleva los productos, no se da por buena', async () => {
  const s = servidor({ deOtro: ['corte'] });
  const r = await avanzar(intento([['corte', 1500], ['barba', 1000]]), s.puertos);
  assert(nadaCobrado(r));
  assertEquals(s.pedidas, ['corte']);
});

Deno.test('la tarjeta regalo se descuenta de una vez entre todas, y si no vale se dice cuanto hay que pedir', async () => {
  const bien = servidor({ vale: { corte: 1500, barba: 1000 } });
  const r = await avanzar(intento([['corte', 1500], ['barba', 1000]], 1800), bien.puertos);
  assert(redondo(r));
  assertEquals([bien.descuentos, r.tarjeta?.aplicadoCents], [[['k-corte', 'k-barba']], 1800]);

  const mal = servidor({ tarjeta: [no('tarjeta_caducada')] });
  const m = await avanzar(intento([['corte', 1500]], 700), mal.puertos);
  assert(!redondo(m) && !nadaCobrado(m) && !quedaPorMandar(m));
  assertMatch(llano(loQuePasa(m, '').texto), /El cobro ya está hecho entero: pide los 7 €/);

  // Se corta al descontarla: repetir no vuelve a cobrar nada, y el servidor contesta con lo que ya habia puesto.
  const corta = servidor({ tarjeta: [corte] });
  const c = await avanzar(intento([['corte', 1500]], 700), corta.puertos);
  assertEquals([c.tarjeta?.estado, quedaPorMandar(c), llano(loQuePasa(c, '').boton)], ['sin_respuesta', true, 'Descontar 7 € de la tarjeta']);
  const c2 = await avanzar(c, corta.puertos);
  assert(redondo(c2));
  assertEquals([corta.pedidas, corta.descuentos], [['corte'], [['k-corte'], ['k-corte']]]);
});

Deno.test('con una sin cobrar, la tarjeta paga lo de las demas y el resto al repetir', async () => {
  const s = servidor({ noLlega: ['barba'], vale: { corte: 1500, barba: 1500 } });
  const r = await avanzar(intento([['corte', 1500], ['barba', 1500]], 2500), s.puertos);
  assertEquals([r.tarjeta?.estado, r.tarjeta?.aplicadoCents, poneLaTarjeta(r)], ['pendiente', 1500, 2500]);
  // De 30 € la tarjeta paga 25: la persona pone 5, y aun no los ha puesto.
  assertEquals(cuentas(r), { cobradoCents: 0, faltaCents: 500 });
  const v = loQuePasa(r, 'en efectivo');
  assertEquals([llano(v.titulo), llano(v.boton)], ['Falta cobrar 5 €', 'Cobrar 5 € en efectivo']);
  assertMatch(llano(v.texto), /^La tarjeta regalo ha pagado 15 €\. De barba no ha llegado respuesta/);

  const otra = await avanzar(r, s.puertos);
  assert(redondo(otra));
  assertEquals([otra.tarjeta?.aplicadoCents, s.descuentos], [2500, [['k-corte'], ['k-corte', 'k-barba']]]);
});

Deno.test('la propina no la paga la tarjeta', async () => {
  const s = servidor({ noLlega: ['barba'], vale: { corte: 1700, barba: 1300 } });
  const i = intento([['corte', 1900], ['barba', 1300]], 2500);
  i.partes[0].propinaCents = 200;
  assertEquals(cuentas(await avanzar(i, s.puertos)), { cobradoCents: 200, faltaCents: 500 });
});

Deno.test('si lo que falta lo paga la tarjeta, no se pide dinero', async () => {
  const s = servidor({ noLlega: ['barba'], vale: { corte: 1500, barba: 1000 } });
  const v = loQuePasa(await avanzar(intento([['corte', 1500], ['barba', 1000]], 2500), s.puertos), 'en efectivo');
  assertEquals([v.titulo, v.boton], ['Falta cobrar barba', 'Terminar']);
});

Deno.test('si la tarjeta dice que no con el cobro a medias, lo suyo se pide y no se le vuelve a preguntar', async () => {
  const s = servidor({ noLlega: ['barba'], tarjeta: [no('tarjeta_caducada')] });
  const r = await avanzar(intento([['corte', 1500], ['barba', 1300]], 2500), s.puertos);
  assertEquals([r.tarjeta?.estado, poneLaTarjeta(r)], ['rechazada', 0]);
  assertEquals(cuentas(r), { cobradoCents: 0, faltaCents: 2800 });
  assertMatch(loQuePasa(r, 'en efectivo').texto, /^La tarjeta regalo no ha valido, y lo que iba a pagar también falta\. tarjeta_caducada/);

  const otra = await avanzar(r, s.puertos);
  assert(redondo(otra));
  assertEquals(s.descuentos.length, 1);

  // Si ya habia pagado una parte, esa se queda.
  const p = servidor({ noLlega: ['barba', 'cejas', 'cejas'], tarjeta: [undefined, no('saldo_insuficiente')], vale: { corte: 1500 } });
  const uno = await avanzar(intento([['corte', 1500], ['barba', 1300], ['cejas', 500]], 2500), p.puertos);
  const dos = await avanzar(uno, p.puertos);
  assertEquals([estados(dos), dos.tarjeta?.estado, poneLaTarjeta(dos)], [['cobrada', 'cobrada', 'sin_respuesta'], 'rechazada', 1500]);
  // De 33 € la tarjeta iba a pagar 25 y ha pagado 15. De lo cobrado, la persona solo ha puesto 3.
  assertEquals(cuentas(dos), { cobradoCents: 300, faltaCents: 1500 });
  const tres = await avanzar(dos, p.puertos);
  assert(redondo(tres));
  assertEquals([poneLaTarjeta(tres), p.descuentos.length], [1500, 2]);
});

Deno.test('de lo que cobro otra persona la tarjeta no paga nada', async () => {
  const s = servidor({ deOtro: ['barba'], vale: { corte: 1500 } });
  const r = await avanzar(intento([['corte', 1500], ['barba', 1000]], 2500), s.puertos);
  assertEquals([s.descuentos, r.tarjeta?.estado, poneLaTarjeta(r)], [[['k-corte']], 'aplicada', 1500]);
  assertEquals(cuentas(r), { cobradoCents: 0, faltaCents: 0 });
  assertEquals(loQuePasa(r, 'en efectivo').texto, 'barba se cobró en otro sitio. No pidas nada más.');
});

Deno.test('sin saber los precios no se inventa ninguna cifra', async () => {
  const s = servidor({ noLlega: ['b'] });
  const v = loQuePasa(await avanzar(intento([['a', null], ['b', null]]), s.puertos), 'en efectivo');
  assertEquals([v.titulo, v.boton], ['Falta cobrar b', 'Cobrar lo que falta']);
  assertMatch(v.texto, /^Lo demás ya está cobrado\./);
});

Deno.test('una venta sin cita avisa de mirar en Caja si se cierra', () => {
  const i: Intento = { partes: [{ ...parte({ nombre: 'Venta', citaId: null, llamada: { rpc: 'x', args: {} }, cents: 500 }), estado: 'sin_respuesta' }], tarjeta: null };
  assertMatch(loQuePasa(i, '').texto, /mira en Caja/);
});

Deno.test('que es quedarse sin respuesta', () => {
  assert(sinRespuesta(corte));
  assert(sinRespuesta(new TypeError('Load failed')));
  assert(sinRespuesta({ message: 'upstream request timeout' }));
  assert(!sinRespuesta(no('cita_ya_cobrada')));
  assert(!sinRespuesta({ message: 'canceling statement due to statement timeout', code: '57014' }));
});

Deno.test('cada cita lleva su descuento; la primera, tambien lo demas del ticket', () => {
  const citas = [{ id: 'c1', nombre: 'Corte', quedaCents: 1500 }, { id: 'c2', nombre: 'Barba', quedaCents: 1000 }];
  const r = repartirTicket(citas, { lineasCents: 500, descuentoCents: 600, propinaCents: 200, valeCents: 0 });
  assertEquals(r.map((x) => [x.descuentoCents, x.cents]), [[400, 1800], [200, 800]]);
  assertEquals(r.reduce((s, x) => s + x.cents, 0), 1500 + 1000 + 500 - 600 + 200);
  // El vale va con la suya, que va la primera.
  const v = repartirTicket(citas, { lineasCents: 0, descuentoCents: 500, propinaCents: 0, valeCents: 1200 });
  assertEquals(v.map((x) => [x.descuentoCents, x.cents]), [[1500, 0], [200, 800]]);
});

Deno.test('lo que se entrega va con el cobro de su persona', async () => {
  const dos = intento([['corte', 1500], ['barba', 1000]]);
  dos.partes[0].clienteId = 'ana';
  dos.partes[1].clienteId = 'leo';
  const bien = await avanzar(dos, servidor().puertos);
  assertEquals([cobroPara(bien, 'ana'), cobroPara(bien, 'leo')], ['k-corte', 'k-barba']);
  // La cita de Leo no ha entrado: lo suyo le espera, no se cuelga del cobro de Ana.
  const aMedias = await avanzar(dos, servidor({ rechaza: { barba: 'cita_no_cobrable' } }).puertos);
  assertEquals([cobroPara(aMedias, 'ana'), cobroPara(aMedias, 'leo')], ['k-corte', undefined]);
  // Sin saber de quien es cada una, con el primero.
  assertEquals(cobroPara(await avanzar(intento([['corte', 1500]]), servidor().puertos), 'ana'), 'k-corte');
});
