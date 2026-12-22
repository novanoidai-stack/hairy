import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { agruparCola, citasSinLlegar, fundirPorConfirmar, huecoEncajaEnFranja, porConfirmarLocal } from './colaDia.ts';
import { cita, iso } from './fixturesAgenda.ts';

const a = (h: string) => new Date(iso(h)).getTime();
const cfg = { retrasoGraceMin: 10, noShowGraceMin: 15, contadorRetraso: true, conCheckIn: true };

Deno.test('por confirmar: pendiente y sin señal por pagar', () => {
  const lista = porConfirmarLocal(
    [
      cita('sin-senal', '12:00', '13:00', { estado: 'pendiente' }),
      cita('con-senal', '12:00', '13:00', { estado: 'pendiente', deposito_requerido: true, deposito_pagado: false }),
      cita('pagada', '12:00', '13:00', { estado: 'pendiente', deposito_requerido: true, deposito_pagado: true }),
      cita('confirmada', '12:00', '13:00'),
    ],
    a('09:00'),
    'manual',
  );
  assertEquals(lista.map((c) => c.id), ['sin-senal', 'pagada']);
});

Deno.test('por confirmar: si las reservas entran solas, o la puso el salon, no hay nada que confirmar', () => {
  const citas = [cita('web', '12:00', '13:00', { estado: 'pendiente', canal: 'web' }), cita('mostrador', '12:00', '13:00', { estado: 'pendiente', canal: 'manual' })];
  assertEquals(porConfirmarLocal(citas, a('09:00'), 'auto'), []);
  assertEquals(porConfirmarLocal(citas, a('09:00'), 'manual').map((c) => c.id), ['web']);
});

Deno.test('por confirmar: lo ya pasado no se pide confirmar', () => {
  assertEquals(porConfirmarLocal([cita('x', '08:00', '08:30', { estado: 'pendiente' })], a('09:00'), 'manual'), []);
});

Deno.test('por confirmar: por orden de hora', () => {
  const lista = porConfirmarLocal(
    [cita('tarde', '15:00', '16:00', { estado: 'pendiente' }), cita('pronto', '10:00', '11:00', { estado: 'pendiente' })],
    a('09:00'),
    'manual',
  );
  assertEquals(lista.map((c) => c.id), ['pronto', 'tarde']);
});

Deno.test('lo que dice la RPC manda; si no trae la lista, vale la cuenta local', () => {
  const local = [{ id: 'l', inicio: iso('10:00'), cliente_id: null, created_at: null, vencida: false }];
  const remota = [{ id: 'r', inicio: iso('11:00'), cliente_id: 'c', created_at: iso('08:00'), vencida: true }];
  assertEquals(fundirPorConfirmar(remota, local).map((c) => c.id), ['r']);
  assertEquals(fundirPorConfirmar(undefined, local).map((c) => c.id), ['l']);
  assertEquals(fundirPorConfirmar([], local), []);
});

Deno.test('sin llegar: lo mas tarde primero, y quien va bien no sale', () => {
  const lista = citasSinLlegar(
    [cita('a', '10:00', '11:00'), cita('b', '10:15', '11:00'), cita('c', '10:28', '11:00')],
    a('10:30'),
    cfg,
  );
  assertEquals(lista.map((x) => [x.cita.id, x.llegada.estado]), [['a', 'quiza_no_vino'], ['b', 'quiza_no_vino']]);
});

Deno.test('sin llegar: un eslabon con la clienta dentro no sale', () => {
  const primero = cita('a', '10:00', '10:20', {
    grupo_id: 'g',
    cliente_id: 'c',
    cita_fases: [{ id: 'f', orden: 1, tipo: 'activa', inicio: iso('10:00'), fin: iso('10:20'), iniciada_at: iso('10:00') }],
  });
  const segundo = cita('b', '10:20', '11:00', { grupo_id: 'g', cliente_id: 'c', orden_en_grupo: 1 });
  assertEquals(citasSinLlegar([primero, segundo], a('10:40'), cfg), []);
});

Deno.test('cola del dia: agrupa y estima', () => {
  const r = agruparCola([
    { id: '1', estado: 'esperando' },
    { id: '2', estado: 'esperando' },
    { id: '3', estado: 'en_atencion' },
    { id: '4', estado: 'completado' },
  ]);
  assertEquals(r.esperando.length, 2);
  assertEquals(r.enAtencion.length, 1);
  assertEquals(r.esperaMin, 40);
});

Deno.test('lista de espera: la franja encaja con el hueco', () => {
  assertEquals(huecoEncajaEnFranja('manana', 600), true);
  assertEquals(huecoEncajaEnFranja('manana', 900), false);
  assertEquals(huecoEncajaEnFranja('tarde', 900), true);
  assertEquals(huecoEncajaEnFranja('cualquiera', 900), true);
  assertEquals(huecoEncajaEnFranja(null, 900), true);
});
