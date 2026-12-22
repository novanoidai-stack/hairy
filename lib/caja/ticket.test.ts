import { assertEquals } from 'jsr:@std/assert@0.224.0';
import { calcularTicket, repartirDescuento, repartoMixto, type EntradaTicket } from './ticket.ts';

const base: EntradaTicket = {
  baseCents: 4500, addonsCents: 0, lineasCents: 0, descuento: 0, descuentoTipo: 'eur',
  propinaCents: 0, usarBono: false, saldoTarjetaCents: 0,
};

Deno.test('ticket simple', () => {
  assertEquals(calcularTicket(base).totalCents, 4500);
});

Deno.test('el total suma extras y lineas, resta descuento y anade propina', () => {
  const t = calcularTicket({ ...base, addonsCents: 500, lineasCents: 1000, descuento: 10, propinaCents: 200 });
  assertEquals(t.pendienteCents, 6000);
  assertEquals(t.descuentoCents, 1000);
  assertEquals(t.totalCents, 5200);
});

Deno.test('el descuento en porcentaje no se aplica a la propina y se topa en el 100', () => {
  assertEquals(calcularTicket({ ...base, descuento: 10, descuentoTipo: 'pct', propinaCents: 300 }).totalCents, 4050 + 300);
  assertEquals(calcularTicket({ ...base, descuento: 150, descuentoTipo: 'pct' }).totalCents, 0);
});

Deno.test('un descuento mayor que el ticket deja el total en cero, no negativo', () => {
  assertEquals(calcularTicket({ ...base, descuento: 100 }).totalCents, 0);
});

Deno.test('con bono el servicio no se cobra pero las lineas y extras si', () => {
  const t = calcularTicket({ ...base, usarBono: true, lineasCents: 1000, addonsCents: 500, descuento: 10, descuentoTipo: 'pct', propinaCents: 100 });
  assertEquals(t.descuentoCents, 150);
  assertEquals(t.totalCents, 1350 + 100);
});

Deno.test('la tarjeta regalo no pasa del neto ni se come la propina', () => {
  const t = calcularTicket({ ...base, saldoTarjetaCents: 10000, propinaCents: 200 });
  assertEquals(t.tarjetaAplicadaCents, 4500);
  assertEquals(t.totalCents, 200);
  assertEquals(calcularTicket({ ...base, saldoTarjetaCents: 1000 }).totalCents, 3500);
});

Deno.test('reparto mixto: siempre cuadra y no se sale del total', () => {
  assertEquals(repartoMixto(4500, 2000), { efectivoCents: 2000, datafonoCents: 2500 });
  assertEquals(repartoMixto(4500, 9000), { efectivoCents: 4500, datafonoCents: 0 });
  assertEquals(repartoMixto(4500, -5), { efectivoCents: 0, datafonoCents: 4500 });
});

Deno.test('el vale quita despues del descuento y antes de la tarjeta regalo', () => {
  const t = calcularTicket({ ...base, descuento: 5, valeCents: 1500, saldoTarjetaCents: 1000, propinaCents: 100 });
  assertEquals([t.descuentoCents, t.valeAplicadoCents, t.netoCents, t.tarjetaAplicadaCents], [500, 1500, 2500, 1000]);
  assertEquals(t.totalCents, 1500 + 100);
});

Deno.test('el vale no deja el ticket en negativo ni se come la propina', () => {
  const t = calcularTicket({ ...base, valeCents: 9000, propinaCents: 200 });
  assertEquals([t.valeAplicadoCents, t.totalCents], [4500, 200]);
});

Deno.test('con bono el vale no quita nada, y sin vale todo sigue igual', () => {
  assertEquals(calcularTicket({ ...base, usarBono: true, lineasCents: 1000, valeCents: 500 }).totalCents, 1000);
  assertEquals(calcularTicket(base).valeAplicadoCents, 0);
});

Deno.test('el descuento se reparte entre las citas: suma lo puesto y a ninguna le quita de mas', () => {
  // La mitad de tres citas de 10 €: entero en la primera no cabia, y se cobraban 20 € en vez de 15.
  assertEquals(repartirDescuento(1500, [1000, 1000, 1000]), [500, 500, 500]);
  assertEquals(repartirDescuento(500, [1500, 1000]), [300, 200]);
  assertEquals(repartirDescuento(600, [1500]), [600]);
  assertEquals(repartirDescuento(9999, [1500, 1000]), [1500, 1000]);
  assertEquals(repartirDescuento(500, [0, 0]), [0, 0]);
  assertEquals(repartirDescuento(0, [1500, 1000]), [0, 0]);
  for (const [d, quedan] of [[100, [333, 333, 334]], [2, [1, 1, 1]], [1999, [700, 1, 1300]], [1, [5000, 5000]]] as const) {
    const partes = repartirDescuento(d, quedan);
    assertEquals(partes.reduce((s, p) => s + p, 0), d);
    assertEquals(partes.every((p, i) => p >= 0 && p <= quedan[i]), true, JSON.stringify([d, quedan, partes]));
  }
});
