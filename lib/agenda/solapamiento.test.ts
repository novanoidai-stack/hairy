import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  fasesDeOtras,
  mensajeSolape,
  modoSolapamiento,
  ocupacionDe,
  veredictoSolape,
  type CitaOcupante,
} from './solapamiento.ts';
import { fasesDe, type CitaRetraso } from '../retrasos.ts';

const iso = (h: string) => new Date(`2026-11-06T${h}:00`).toISOString();

function c(id: string, ini: string, fin: string, extra: Partial<CitaOcupante> = {}): CitaOcupante {
  return { id, inicio: iso(ini), fin: iso(fin), profesional_id: 'P1', ...extra };
}

const f = (x: CitaOcupante) => fasesDe(x as unknown as CitaRetraso);

const TINTE = c('T', '10:00', '12:00', { fin_activa: iso('10:30'), fin_espera: iso('11:30') });

Deno.test('sin clave o con un valor raro, siempre: nadie pierde el poder forzar sin elegirlo', () => {
  assertEquals(modoSolapamiento(null), 'siempre');
  assertEquals(modoSolapamiento({}), 'siempre');
  assertEquals(modoSolapamiento({ solapamiento: 'lo que sea' }), 'siempre');
});

Deno.test('lo que el salon elige expresamente manda', () => {
  assertEquals(modoSolapamiento({ solapamiento: 'nunca' }), 'nunca');
  assertEquals(modoSolapamiento({ solapamiento: 'reposo' }), 'reposo');
  assertEquals(modoSolapamiento({ solapamiento: 'siempre' }), 'siempre');
});

Deno.test('sin nadie cerca, libre', () => {
  assertEquals(ocupacionDe(f(c('N', '09:00', '09:30')), [f(TINTE)]), 'libre');
});

Deno.test('tocarse en el borde es libre', () => {
  assertEquals(ocupacionDe(f(c('N', '12:00', '12:30')), [f(TINTE)]), 'libre');
});

Deno.test('dos trabajos a la vez, encima', () => {
  assertEquals(ocupacionDe(f(c('N', '10:15', '10:45')), [f(TINTE)]), 'encima');
});

Deno.test('dentro del reposo de otra, reposo', () => {
  assertEquals(ocupacionDe(f(c('N', '10:40', '11:10')), [f(TINTE)]), 'reposo');
});

Deno.test('salirse del reposo y pisar el segundo tramo es encima', () => {
  assertEquals(ocupacionDe(f(c('N', '11:15', '11:45')), [f(TINTE)]), 'encima');
});

Deno.test('otra cita dentro del reposo de la candidata tambien es reposo', () => {
  assertEquals(ocupacionDe(f(TINTE), [f(c('N', '10:40', '11:10'))]), 'reposo');
});

Deno.test('encima gana a reposo aunque haya las dos cosas', () => {
  const otras = [f(c('A', '10:40', '11:00')), f(c('B', '10:15', '10:25'))];
  assertEquals(ocupacionDe(f(TINTE), otras), 'encima');
});

Deno.test('la tabla del ajuste, casilla a casilla', () => {
  assertEquals(veredictoSolape('nunca', 'encima'), { permitido: false, forzable: false });
  assertEquals(veredictoSolape('nunca', 'reposo'), { permitido: false, forzable: false });
  assertEquals(veredictoSolape('reposo', 'encima'), { permitido: false, forzable: false });
  assertEquals(veredictoSolape('reposo', 'reposo'), { permitido: true, forzable: false });
  assertEquals(veredictoSolape('siempre', 'encima'), { permitido: false, forzable: true });
  assertEquals(veredictoSolape('siempre', 'reposo'), { permitido: true, forzable: false });
  for (const modo of ['nunca', 'reposo', 'siempre'] as const) {
    assertEquals(veredictoSolape(modo, 'libre'), { permitido: true, forzable: false });
  }
});

Deno.test('solo otras citas del mismo profesional y sin la propia', () => {
  const otras = fasesDeOtras([c('yo', '10:00', '10:30'), c('b', '10:00', '10:30', { profesional_id: 'P2' }), c('c', '11:00', '11:30')], 'P1', 'yo');
  assertEquals(otras.map((x) => x.id), ['c']);
});

Deno.test('los mensajes dicen por que y no sobran', () => {
  assertEquals(mensajeSolape('reposo', 'libre', 'Laura'), null);
  assertEquals(mensajeSolape('reposo', 'reposo', 'Laura'), null);
  assertEquals(mensajeSolape('siempre', 'reposo', 'Laura'), null);
  assertEquals(mensajeSolape('siempre', 'encima', 'Laura'), 'Laura ya tiene otra clienta a esa hora.');
  assertEquals(
    mensajeSolape('reposo', 'encima', 'Laura'),
    'Laura ya tiene otra clienta a esa hora. Tu salón solo deja encajar citas dentro de un reposo.',
  );
  assertEquals(
    mensajeSolape('nunca', 'encima', 'Laura'),
    'Laura ya tiene otra clienta a esa hora. Tu salón no permite solapar citas.',
  );
  assertEquals(
    mensajeSolape('nunca', 'reposo', 'Laura', ' (servicio 2)'),
    'Esa hora cae en un reposo de Laura (servicio 2) y tu salón no permite citas dentro de un reposo.',
  );
});
