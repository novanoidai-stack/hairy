import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { formaDeCita, nivelDeContenido, senalPendiente, usaCobros } from './formaCita.ts';
import { cita, iso } from './fixturesAgenda.ts';

const hora = (h: string) => new Date(iso(h)).getTime();
const forma = (c: any, h = '09:00') => formaDeCita(c, hora(h)).forma;

Deno.test('forma: sin confirmar, confirmada', () => {
  assertEquals(forma(cita('a', '10:00', '11:00', { estado: 'pendiente' })), 'sin_confirmar');
  assertEquals(forma(cita('a', '10:00', '11:00')), 'confirmada');
});

Deno.test('forma: en el salon solo si alguien marco que ha llegado, no por el reloj', () => {
  assertEquals(forma(cita('a', '10:00', '11:00'), '10:30'), 'confirmada');
  const dentro = cita('a', '10:00', '11:00', {
    cita_fases: [{ id: 'f', orden: 1, tipo: 'activa', inicio: iso('10:00'), fin: iso('11:00'), iniciada_at: iso('10:02') }],
  });
  assertEquals(forma(dentro, '10:30'), 'en_salon');
});

Deno.test('forma: terminada sin cobrar lleva la marca, cobrada no', () => {
  const sin = formaDeCita(cita('a', '10:00', '11:00', { estado: 'completada' }), hora('12:00'));
  assertEquals([sin.forma, sin.pendienteCobro, sin.etiqueta], ['terminada', true, 'Sin cobrar']);
  const con = formaDeCita(cita('a', '10:00', '11:00', { estado: 'completada', cobrada: true }), hora('12:00'));
  assertEquals([con.forma, con.pendienteCobro], ['cobrada', false]);
});

Deno.test('forma: cita viva pasada de hora queda por cobrar', () => {
  const v = formaDeCita(cita('a', '10:00', '11:00'), hora('12:00'));
  assertEquals([v.forma, v.pendienteCobro], ['terminada', true]);
});

Deno.test('forma: lo normal no se dice', () => {
  assertEquals(formaDeCita(cita('a', '10:00', '11:00'), hora('09:00')).etiqueta, '');
});

Deno.test('forma: no vino y cancelada', () => {
  assertEquals(forma(cita('a', '10:00', '11:00', { estado: 'no_presentada' })), 'no_vino');
  assertEquals(forma(cita('a', '10:00', '11:00', { estado: 'cancelada' })), 'cancelada');
});

Deno.test('contenido: en 15 minutos solo el nombre, en una hora todo', () => {
  assertEquals(nivelDeContenido(24), 'nombre');
  assertEquals(nivelDeContenido(36), 'nombre_hora');
  assertEquals(nivelDeContenido(48), 'dos_lineas');
  assertEquals(nivelDeContenido(96), 'completo');
});

Deno.test('senal pendiente: pedida y sin pagar', () => {
  assertEquals(senalPendiente({ deposito_requerido: true, deposito_pagado: false }), true);
  assertEquals(senalPendiente({ deposito_requerido: true, deposito_pagado: true }), false);
  assertEquals(senalPendiente({ deposito_requerido: false }), false);
  assertEquals(senalPendiente({ deposito_requerido: true, estado: 'cancelada' }), false);
});

Deno.test('salon sin check-in: la hora dice quien esta en silla', () => {
  const v = formaDeCita(cita('a', '10:00', '11:00'), hora('10:30'), { porHora: true });
  assertEquals([v.forma, v.etiqueta, v.pendienteCobro], ['en_salon', 'En curso', false]);
});

Deno.test('salon sin check-in: antes y despues de su hora no esta en curso', () => {
  assertEquals(formaDeCita(cita('a', '10:00', '11:00'), hora('09:59'), { porHora: true }).forma, 'confirmada');
  assertEquals(formaDeCita(cita('a', '10:00', '11:00'), hora('10:00'), { porHora: true }).forma, 'en_salon');
  assertEquals(formaDeCita(cita('a', '10:00', '11:00'), hora('11:00'), { porHora: true }).forma, 'terminada');
});

Deno.test('salon sin check-in: solo se pinta en curso lo confirmado', () => {
  assertEquals(formaDeCita(cita('a', '10:00', '11:00', { estado: 'pendiente' }), hora('10:30'), { porHora: true }).forma, 'sin_confirmar');
  assertEquals(formaDeCita(cita('a', '10:00', '11:00', { estado: 'cancelada' }), hora('10:30'), { porHora: true }).forma, 'cancelada');
  assertEquals(formaDeCita(cita('a', '10:00', '11:00', { estado: 'no_presentada' }), hora('10:30'), { porHora: true }).forma, 'no_vino');
  assertEquals(formaDeCita(cita('a', '10:00', '11:00', { cobrada: true }), hora('10:30'), { porHora: true }).forma, 'cobrada');
});

Deno.test('una marca real dice «En el salón» aunque el salon vaya por la hora', () => {
  const dentro = cita('a', '10:00', '11:00', {
    cita_fases: [{ id: 'f', orden: 1, tipo: 'activa', inicio: iso('10:00'), fin: iso('11:00'), iniciada_at: iso('10:02') }],
  });
  assertEquals(formaDeCita(dentro, hora('10:30'), { porHora: true }).etiqueta, 'En el salón');
});

Deno.test('salon que no cobra aqui: lo pasado no queda pendiente de nada', () => {
  const v = formaDeCita(cita('a', '10:00', '11:00'), hora('12:00'), { sinCobros: true });
  assertEquals([v.forma, v.pendienteCobro, v.etiqueta], ['terminada', false, 'Terminada']);
});

Deno.test('usaCobros: un cobro de los ultimos 14 dias basta', () => {
  const ahora = hora('12:00');
  const hace = (d: number) => new Date(ahora - d * 86400000).toISOString();
  assertEquals(usaCobros([], ahora), false);
  assertEquals(usaCobros([{ cobrada: false, inicio: hace(1) }], ahora), false);
  assertEquals(usaCobros([{ cobrada: true, inicio: hace(13) }], ahora), true);
  assertEquals(usaCobros([{ cobrada: true, inicio: hace(15) }], ahora), false);
});
