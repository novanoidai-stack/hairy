import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { decidirEstirado, finMinimoMs, payloadEstirar } from './estirar.ts';
import { cita, DIA, iso, tinte } from './fixturesAgenda.ts';

const ms = (h: string) => new Date(iso(h)).getTime();
const estirar = (c: any, fin: string, otras: any[] = [], solapamiento: any = 'reposo') =>
  decidirEstirado({ cita: c, finMs: ms(fin), dia: DIA, citas: [c, ...otras], franjas: [], cierreMs: ms('20:00'), solapamiento });

Deno.test('sin reposo: las tres marcas se mueven juntas', () => {
  const c = cita('a', '10:00', '11:00', { fin_activa: iso('11:00'), fin_espera: iso('11:00') });
  assertEquals(payloadEstirar(c, ms('11:30')), {
    fin: iso('11:30'),
    fin_activa: iso('11:30'),
    fin_espera: iso('11:30'),
  });
});

Deno.test('con reposo y parte final: solo se alarga el final', () => {
  const c = tinte('a', '10:00', '10:30', '11:00', '11:30');
  assertEquals(payloadEstirar(c, ms('12:00')), { fin: iso('12:00') });
});

Deno.test('acaba en el reposo: se alarga el reposo', () => {
  const c = tinte('a', '10:00', '10:30', '11:00', '11:00');
  assertEquals(payloadEstirar(c, ms('11:30')), { fin: iso('11:30'), fin_espera: iso('11:30') });
});

Deno.test('no se puede encoger por debajo de 5 minutos', () => {
  assertEquals(finMinimoMs(cita('a', '10:00', '11:00')), ms('10:05'));
  const d = estirar(cita('a', '10:00', '11:00'), '09:00');
  assertEquals(d.tipo, 'ok');
  if (d.tipo === 'ok') assertEquals(d.finMs, ms('10:05'));
});

Deno.test('con reposo no se come los tramos de antes', () => {
  assertEquals(finMinimoMs(tinte('a', '10:00', '10:30', '11:00', '11:30')), ms('11:05'));
  assertEquals(finMinimoMs(tinte('a', '10:00', '10:30', '11:00', '11:00')), ms('10:35'));
});

Deno.test('dejar el borde donde estaba no hace nada', () => {
  assertEquals(estirar(cita('a', '10:00', '11:00'), '11:00').tipo, 'sin_cambio');
});

Deno.test('chocar con la siguiente: rechazo que dice con que', () => {
  const d = estirar(cita('a', '10:00', '11:00'), '11:30', [cita('b', '11:15', '12:00')]);
  assertEquals(d.tipo, 'rechazo');
  if (d.tipo === 'rechazo') assertEquals(d.mensaje.includes('11:15'), true);
});

Deno.test('estirar hasta el trabajo de otra cita: rechazo', () => {
  const host = tinte('h', '10:30', '11:00', '12:00', '12:30');
  assertEquals(estirar(cita('a', '10:00', '10:20'), '10:45', [host]).tipo, 'rechazo');
});

Deno.test('estirar dentro del reposo de otra cabe, salvo con nunca', () => {
  const host = tinte('h', '10:00', '10:30', '12:00', '12:30');
  const dentro = cita('a', '10:30', '10:50');
  assertEquals(estirar(dentro, '11:30', [host]).tipo, 'ok');
  assertEquals(estirar(dentro, '11:30', [host], 'nunca').tipo, 'rechazo');
});

Deno.test('siempre: chocar se puede forzar con aviso', () => {
  const d = estirar(cita('a', '10:00', '11:00'), '11:30', [cita('b', '11:15', '12:00')], 'siempre');
  assertEquals(d.tipo, 'aviso_solape');
});

Deno.test('cruzar el cierre: aviso', () => {
  assertEquals(estirar(cita('a', '19:00', '19:30'), '20:30').tipo, 'aviso_franja');
});
