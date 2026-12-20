import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  aCents,
  citasACobrar,
  estadoSenal,
  fianzaRetenida,
  lineaDesplazamiento,
  resumenCobro,
  senalPagadaCents,
  type CitaCobrable,
} from './dineroCita.ts';

const iso = (h: string) => new Date(`2026-11-06T${h}:00`).toISOString();

function c(id: string, ini: string, fin: string, extra: Partial<CitaCobrable> = {}): CitaCobrable {
  return { id, inicio: iso(ini), fin: iso(fin), grupo_id: 'G', cliente_id: 'cli', estado: 'confirmada', ...extra };
}

Deno.test('senal: solo cuenta la pagada, y en cualquiera de sus nombres', () => {
  assertEquals(
    senalPagadaCents([
      { tipo: 'senal', estado: 'pagado', importe_cents: 1000 },
      { tipo: 'senal', estado: 'paid', importe_cents: 500 },
      { tipo: 'senal', estado: 'pendiente', importe_cents: 9000 },
      { tipo: 'cobro', estado: 'pagado', importe_cents: 9000 },
    ]),
    1500,
  );
  assertEquals(senalPagadaCents(null), 0);
});

Deno.test('fianza retenida', () => {
  assertEquals(fianzaRetenida([{ tipo: 'senal', estado: 'retenido', id: 'p' }])?.id, 'p');
  assertEquals(fianzaRetenida([{ tipo: 'senal', estado: 'pagado' }]), null);
});

Deno.test('estado de la senal, por orden de lo que mas pesa', () => {
  assertEquals(estadoSenal({}), { tipo: 'ninguna' });
  assertEquals(
    estadoSenal({ deposito_requerido: true, deposito_importe: '12.50', senal_enviada: true }),
    { tipo: 'pendiente', cents: 1250, enviada: true },
  );
  assertEquals(
    estadoSenal({ deposito_requerido: true, deposito_pagado: true, deposito_importe: 12 }),
    { tipo: 'pagada', cents: 1200 },
  );
  assertEquals(
    estadoSenal({ deposito_requerido: true, pagos: [{ tipo: 'senal', estado: 'pagado', importe_cents: 700 }] }),
    { tipo: 'pagada', cents: 700 },
  );
  assertEquals(
    estadoSenal({ deposito_requerido: true, pagos: [{ tipo: 'senal', estado: 'retenido', importe_cents: 700, id: 'h' }] }),
    { tipo: 'retenida', cents: 700, pagoId: 'h' },
  );
});

Deno.test('una cita suelta se cobra sola', () => {
  const a = c('A', '10:00', '10:30', { grupo_id: null });
  assertEquals(citasACobrar(a, [a]).map((x) => x.id), ['A']);
});

Deno.test('una cadena se cobra junta', () => {
  const todas = [c('A', '10:00', '10:30'), c('B', '10:30', '11:00')];
  assertEquals(citasACobrar(todas[0], todas).map((x) => x.id), ['A', 'B']);
});

Deno.test('lo ya cobrado no se vuelve a cobrar: el servidor lo rechazaria', () => {
  const todas = [c('A', '10:00', '10:30', { cobrada: true }), c('B', '10:30', '11:00')];
  assertEquals(citasACobrar(todas[1], todas).map((x) => x.id), ['B']);
});

Deno.test('los tramos anulados o de no presentada no se cobran', () => {
  const todas = [
    c('A', '10:00', '10:30'),
    c('B', '10:30', '11:00', { estado: 'cancelada' }),
    c('C', '11:00', '11:30', { estado: 'no_presentada' }),
  ];
  assertEquals(citasACobrar(todas[0], todas).map((x) => x.id), ['A']);
});

Deno.test('solo esta se puede pedir a mano', () => {
  const todas = [c('A', '10:00', '10:30'), c('B', '10:30', '11:00')];
  assertEquals(citasACobrar(todas[1], todas, 'solo_esta').map((x) => x.id), ['B']);
});

Deno.test('un grupo son personas distintas: cada una paga lo suyo', () => {
  const todas = [
    c('Novia', '10:00', '11:00', { cliente_id: 'c1' }),
    c('Madrina', '10:00', '11:00', { cliente_id: 'c2' }),
  ];
  assertEquals(citasACobrar(todas[0], todas).map((x) => x.id), ['Novia']);
  assertEquals(citasACobrar(todas[0], todas, 'todas').map((x) => x.id), ['Novia', 'Madrina']);
});

Deno.test('si no hay agenda cargada se cobra la que hay', () => {
  const a = c('A', '10:00', '10:30');
  assertEquals(citasACobrar(a, null).map((x) => x.id), ['A']);
});

Deno.test('resumen de una cita con todo', () => {
  assertEquals(
    resumenCobro([{ servicioCents: 4500, extrasCents: 500, productosCents: 1000, senalCents: 1000 }]),
    { pendienteCents: 3500, senalCents: 1000, extrasCents: 500, productosCents: 1000, desplazamientoCents: 0, totalCents: 5000, brutoCents: 6000 },
  );
});

Deno.test('el desplazamiento suma al total pero no al servicio que recibe el cobro', () => {
  // Va como linea propia del ticket (lineaDesplazamiento): si entrara en pendienteCents se cobraria dos veces.
  const r = resumenCobro([
    { servicioCents: 3000, desplazamientoCents: 500, senalCents: 1000 },
    { servicioCents: 2000 },
  ]);
  assertEquals(r.pendienteCents, 4000);
  assertEquals(r.desplazamientoCents, 500);
  assertEquals(r.totalCents, 4500);
  assertEquals(r.brutoCents, 5500);
});

Deno.test('la linea del desplazamiento solo existe si se cobra algo', () => {
  assertEquals(lineaDesplazamiento(0), []);
  assertEquals(lineaDesplazamiento(-5), []);
  assertEquals(lineaDesplazamiento(750), [{ nombre: 'Desplazamiento', precio: '7.5', cantidad: '1', tipo: 'servicio' }]);
});

Deno.test('una senal mayor que el servicio no deja negativo', () => {
  const r = resumenCobro([{ servicioCents: 2000, senalCents: 3000 }]);
  assertEquals(r.pendienteCents, 0);
  assertEquals(r.totalCents, 0);
  assertEquals(r.brutoCents, 2000);
});

Deno.test('la senal que sobra en una cita no rebaja la siguiente', () => {
  const r = resumenCobro([
    { servicioCents: 2000, senalCents: 3000 },
    { servicioCents: 4000 },
  ]);
  assertEquals(r.totalCents, 4000);
});

Deno.test('aCents evita los decimales que no existen', () => {
  assertEquals(aCents(19.99), 1999);
  assertEquals(aCents('32.5'), 3250);
  assertEquals(aCents(null), 0);
  assertEquals(aCents('x'), 0);
});
