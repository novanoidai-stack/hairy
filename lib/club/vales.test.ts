import { assertEquals, assertMatch } from 'jsr:@std/assert@0.224.0';
import { fraseDeVale, limpiarCodigo, porQueNoSeDa, usoDelVale, type CitaDelTicket, type LineaDelTicket, type TicketParaVale, type ValeConDueno } from './vales.ts';

const CORTE = 'srv-corte';
const corteGratis: ValeConDueno = {
  id: 'v1', nombre: 'Un corte gratis', codigo: 'K7QX', tipo: 'servicio', servicio_id: CORTE, producto_id: null,
  valor_cents: 1500, caduca: '2027-01-20', cliente_id: 'ana', cliente: 'Ana Prueba',
};
const dosMenos: ValeConDueno = { ...corteGratis, id: 'v2', nombre: '2 € menos', tipo: 'descuento', servicio_id: null, valor_cents: 200 };
const bebida: ValeConDueno = { ...corteGratis, id: 'v3', nombre: 'Una bebida', tipo: 'otro', servicio_id: null, valor_cents: 0 };

const corte: CitaDelTicket = { id: 'c1', clienteId: 'ana', servicioId: CORTE, nombre: 'Corte', precioCents: 1500, senalCents: 0, addonsCents: 0 };
const cera: LineaDelTicket = { tipo: 'producto', refId: 'cera', nombre: 'Cera', unidadCents: 1200, cantidad: 1 };
const enCita = (cambios: Partial<TicketParaVale> = {}): TicketParaVale =>
  ({ modo: 'cita', citas: [corte], lineas: [], clienteId: null, descuentoCents: 0, usarBono: false, conOtro: false, ...cambios });
const enVenta = (cambios: Partial<TicketParaVale> = {}): TicketParaVale =>
  ({ modo: 'venta', citas: [], lineas: [], clienteId: 'ana', descuentoCents: 0, usarBono: false, conOtro: false, ...cambios });

const por = (u: ReturnType<typeof usoDelVale>) => (u.como === 'no' ? u.por : '');
// Los importes llevan el espacio duro antes del simbolo.
const nota = (u: ReturnType<typeof usoDelVale>) => (u.como === 'descuenta' || u.como === 'entrega' ? u.nota ?? '' : '').replace(/\u00a0/g, ' ');

Deno.test('un vale de servicio deja a cero su cita', () => {
  assertEquals(usoDelVale(corteGratis, enCita()), { como: 'descuenta', cents: 1500, citaId: 'c1', nota: null, dudoso: false });
});

Deno.test('no quita mas que el servicio aunque haya productos en el ticket', () => {
  const u = usoDelVale(corteGratis, enCita({ citas: [{ ...corte, precioCents: 1200 }], lineas: [cera] }));
  assertEquals(u.como === 'descuenta' && u.cents, 1200);
});

Deno.test('con la senal pagada quita solo lo que falta, y lo dice', () => {
  const u = usoDelVale(corteGratis, enCita({ citas: [{ ...corte, senalCents: 1000 }] }));
  assertEquals(u.como === 'descuenta' && u.cents, 500);
  assertMatch(nota(u), /señal de 10 € ya está pagada: quita los 5 € que faltan/);
  assertMatch(por(usoDelVale(corteGratis, enCita({ citas: [{ ...corte, senalCents: 1500 }] }))), /señal ya ha pagado/);
});

Deno.test('el descuento a mano va antes: el vale quita lo que queda', () => {
  const u = usoDelVale(corteGratis, enCita({ descuentoCents: 600 }));
  assertEquals(u.como === 'descuenta' && u.cents, 900);
  assertMatch(por(usoDelVale(corteGratis, enCita({ descuentoCents: 1500 }))), /descuento que has puesto/);
});

Deno.test('si el servicio es otro, avisa y deja decidir', () => {
  const u = usoDelVale(corteGratis, enCita({ citas: [{ ...corte, servicioId: 'srv-corte-barba', nombre: 'Corte y barba', precioCents: 2200 }] }));
  assertEquals(u, { como: 'descuenta', cents: 1500, citaId: 'c1', nota: 'Es de otro servicio, no de Corte y barba.', dudoso: true });
});

Deno.test('el servicio puede estar en una linea añadida a la cita', () => {
  const u = usoDelVale(corteGratis, enCita({
    citas: [{ ...corte, servicioId: 'srv-barba', nombre: 'Barba', precioCents: 800 }],
    lineas: [{ tipo: 'servicio', refId: CORTE, nombre: 'Corte', unidadCents: 1500, cantidad: 1 }],
  }));
  assertEquals(u, { como: 'descuenta', cents: 1500, citaId: 'c1', nota: null, dudoso: false });
});

Deno.test('un vale de otra persona no entra, y dice de quien es', () => {
  assertEquals(por(usoDelVale({ ...corteGratis, cliente_id: 'leo', cliente: 'Leo Prueba' }, enCita())), 'Es de Leo Prueba, y este cobro no.');
  assertEquals(por(usoDelVale({ ...bebida, cliente_id: 'leo', cliente: 'Leo Prueba' }, enVenta())), 'Es de Leo Prueba, y esta venta no.');
  assertMatch(por(usoDelVale(corteGratis, enCita({ citas: [{ ...corte, clienteId: null }] }))), /Ponl[ao] en la cita/);
});

Deno.test('en una venta sin nadie puesto vale: el dueno del vale pasa a ser quien compra', () => {
  assertEquals(usoDelVale(dosMenos, enVenta({ clienteId: null, lineas: [cera] })).como, 'descuenta');
});

Deno.test('en una venta sin servicios, el del vale entra en el ticket', () => {
  assertEquals(usoDelVale(corteGratis, enVenta()), { como: 'anade' });
  assertEquals(usoDelVale(corteGratis, enVenta({ lineas: [cera] })), { como: 'anade' });
});

Deno.test('de descuento: hasta lo que hay, y si sobra lo dice', () => {
  assertEquals(usoDelVale(dosMenos, enCita()), { como: 'descuenta', cents: 200, citaId: 'c1', nota: null, dudoso: false });
  const u = usoDelVale(dosMenos, enVenta({ lineas: [{ ...cera, unidadCents: 150 }] }));
  assertEquals(u.como === 'descuenta' && u.cents, 150);
  assertEquals(nota(u), 'Es de 2 €. Aquí quita 1,50 € y se gasta entero.');
  assertMatch(por(usoDelVale(dosMenos, enVenta())), /No queda nada por cobrar/);
});

Deno.test('con varias citas va en la que casa, y no cuenta lo que se cobra en las demas', () => {
  const barba: CitaDelTicket = { ...corte, id: 'c2', servicioId: 'srv-barba', nombre: 'Barba', precioCents: 800 };
  const u = usoDelVale(corteGratis, enCita({ citas: [barba, corte] }));
  assertEquals(u.como === 'descuenta' && [u.citaId, u.cents], ['c1', 1500]);
  // Con todo descontado a mano no queda sitio en ninguna. Con 20 € de 23, en la del corte quedan 1,96 €.
  assertMatch(por(usoDelVale(dosMenos, enCita({ citas: [barba, corte], descuentoCents: 2300 }))), /descuento que has puesto/);
  const casi = usoDelVale(dosMenos, enCita({ citas: [barba, corte], descuentoCents: 2000 }));
  assertEquals(casi.como === 'descuenta' && [casi.citaId, casi.cents], ['c1', 196]);
});

Deno.test('con un descuento a mano, el vale de un servicio no paga lo demas del ticket', () => {
  // Corte de 15 € y cera de 2,50 €, con un 20 %: el corte queda en 12 € y la cera en 2 €, que se pagan.
  const u = usoDelVale(corteGratis, enCita({ lineas: [{ ...cera, unidadCents: 250 }], descuentoCents: 350 }));
  assertEquals(u.como === 'descuenta' && u.cents, 1200);
  assertEquals(nota(u), 'Con el descuento que has puesto quita 12 €, y se gasta entero.');
  const venta = usoDelVale(corteGratis, enVenta({ lineas: [{ tipo: 'servicio', refId: CORTE, nombre: 'Corte', unidadCents: 1500, cantidad: 1 }, { ...cera, unidadCents: 250 }], descuentoCents: 350 }));
  assertEquals(venta.como === 'descuenta' && venta.cents, 1200);
  // Otra cita del mismo cobro tambien lleva su parte.
  const barba: CitaDelTicket = { ...corte, id: 'c2', servicioId: 'srv-barba', nombre: 'Barba', precioCents: 1000 };
  const dos = usoDelVale(corteGratis, enCita({ citas: [corte, barba], descuentoCents: 500 }));
  assertEquals(dos.como === 'descuenta' && [dos.citaId, dos.cents], ['c1', 1200]);
});

Deno.test('con varias personas en el cobro, solo cuentan sus citas', () => {
  const deLeo: CitaDelTicket = { ...corte, id: 'c9', clienteId: 'leo', precioCents: 9900 };
  const u = usoDelVale(corteGratis, enCita({ citas: [deLeo, corte] }));
  assertEquals(u.como === 'descuenta' && u.citaId, 'c1');
});

Deno.test('con bono o con otro vale puesto, el de dinero no entra y el de entregar si', () => {
  assertMatch(por(usoDelVale(corteGratis, enCita({ usarBono: true }))), /bono ya paga/);
  assertMatch(por(usoDelVale(dosMenos, enCita({ conOtro: true }))), /un vale por cobro/);
  assertEquals(usoDelVale(bebida, enCita({ usarBono: true, conOtro: true })), { como: 'entrega', nota: null });
});

Deno.test('un producto regalado que tambien esta en el ticket se avisa', () => {
  const u = usoDelVale({ ...bebida, tipo: 'producto', producto_id: 'cera' }, enCita({ lineas: [cera] }));
  assertMatch(nota(u), /También está en el ticket/);
});

Deno.test('un servicio que ya no esta en el catalogo no descuenta nada solo', () => {
  const u = usoDelVale({ ...corteGratis, valor_cents: 0 }, enCita());
  assertMatch(nota(u), /descuéntalo a mano/);
});

Deno.test('los extras de la cita no los paga un vale de servicio', () => {
  const u = usoDelVale(corteGratis, enCita({ citas: [{ ...corte, addonsCents: 500 }] }));
  assertEquals(u.como === 'descuenta' && u.cents, 1500);
});

Deno.test('codigo escrito de cualquier manera', () => {
  assertEquals(limpiarCodigo(' k7-qx '), 'K7QX');
});

Deno.test('cada fallo del servidor tiene su frase', () => {
  assertMatch(fraseDeVale({ message: 'vale_no_valido' }) ?? '', /ya está usado o ha caducado/);
  assertEquals(fraseDeVale({ message: 'cita_ya_cobrada' }), null);
  assertEquals(porQueNoSeDa('usado'), 'Ese vale ya está usado.');
  assertEquals(porQueNoSeDa('vale'), 'Ese vale ya no existe.');
});
