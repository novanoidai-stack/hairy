import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  accionPrincipal,
  citaEditable,
  citaEnSalon,
  faseDeCita,
  fmtEuros,
  gestosDeCita,
  primeraFase,
  type CitaParaEstado,
} from './estadoCita.ts';

const AHORA = new Date('2026-11-06T11:00:00').getTime();

function cita(parcial: Partial<CitaParaEstado> = {}): CitaParaEstado {
  return {
    estado: 'confirmada',
    cobrada: false,
    inicio: '2026-11-06T12:00:00',
    fin: '2026-11-06T13:00:00',
    cita_fases: [{ orden: 1, tipo: 'activa' }],
    ...parcial,
  };
}

const enSilla = [{ orden: 1, tipo: 'activa', iniciada_at: '2026-11-06T10:55:00' }];

Deno.test('cada estado de la BD cae en su fase', () => {
  assertEquals(faseDeCita(cita({ estado: 'pendiente' }), AHORA), 'sin_confirmar');
  assertEquals(faseDeCita(cita(), AHORA), 'confirmada');
  assertEquals(faseDeCita(cita({ estado: 'completada' }), AHORA), 'terminada');
  assertEquals(faseDeCita(cita({ estado: 'no_presentada' }), AHORA), 'no_vino');
  assertEquals(faseDeCita(cita({ estado: 'cancelada' }), AHORA), 'cancelada');
});

Deno.test('una marca en la primera fase es estar en el salon', () => {
  assertEquals(faseDeCita(cita({ cita_fases: enSilla }), AHORA), 'en_salon');
  assert(citaEnSalon(cita({ cita_fases: enSilla, estado: 'pendiente' })));
});

Deno.test('la marca no resucita una cita cerrada', () => {
  assertEquals(citaEnSalon(cita({ cita_fases: enSilla, estado: 'completada' })), false);
  assertEquals(citaEnSalon(cita({ cita_fases: enSilla, cobrada: true })), false);
  assertEquals(citaEnSalon(cita({ cita_fases: enSilla, estado: 'cancelada' })), false);
  assertEquals(citaEnSalon(cita({ cita_fases: enSilla, estado: 'no_presentada' })), false);
});

Deno.test('cobrada gana a confirmada: el cobro no toca el estado', () => {
  assertEquals(faseDeCita(cita({ cobrada: true }), AHORA), 'cobrada');
  assertEquals(faseDeCita(cita({ cobrada: true, estado: 'completada' }), AHORA), 'cobrada');
});

Deno.test('cancelada y no vino ganan al cobro', () => {
  assertEquals(faseDeCita(cita({ cobrada: true, estado: 'cancelada' }), AHORA), 'cancelada');
  assertEquals(faseDeCita(cita({ cobrada: true, estado: 'no_presentada' }), AHORA), 'no_vino');
});

Deno.test('una cita viva cuya hora ya paso cuenta como terminada', () => {
  const pasada = cita({ inicio: '2026-11-06T09:00:00', fin: '2026-11-06T10:00:00' });
  assertEquals(faseDeCita(pasada, AHORA), 'terminada');
  assertEquals(faseDeCita({ ...pasada, estado: 'pendiente' }, AHORA), 'terminada');
});

Deno.test('en el salon sigue en el salon aunque se pase de hora', () => {
  const larga = cita({ inicio: '2026-11-06T09:00:00', fin: '2026-11-06T10:00:00', cita_fases: enSilla });
  assertEquals(faseDeCita(larga, AHORA), 'en_salon');
});

Deno.test('sin estado se lee como pendiente, igual que el default de la columna', () => {
  assertEquals(faseDeCita(cita({ estado: null }), AHORA), 'sin_confirmar');
});

Deno.test('finalizada, que solo existe en el frontend, es terminada', () => {
  assertEquals(faseDeCita(cita({ estado: 'finalizada' }), AHORA), 'terminada');
});

Deno.test('la accion cambia con el estado: Confirmar, Ha llegado, Cobrar', () => {
  const ctx = { ahoraMs: AHORA, totalCents: 4500 };
  assertEquals(accionPrincipal(cita({ estado: 'pendiente' }), ctx)?.etiqueta, 'Confirmar');
  assertEquals(accionPrincipal(cita(), ctx)?.etiqueta, 'Ha llegado');
  assertEquals(accionPrincipal(cita({ cita_fases: enSilla }), ctx)?.etiqueta, 'Cobrar 45 €');
  assertEquals(accionPrincipal(cita({ estado: 'completada' }), ctx)?.etiqueta, 'Cobrar 45 €');
  assertEquals(accionPrincipal(cita({ cobrada: true }), ctx)?.tipo, 'proxima');
  assertEquals(accionPrincipal(cita({ estado: 'no_presentada' }), ctx)?.tipo, 'reagendar');
  assertEquals(accionPrincipal(cita({ estado: 'cancelada' }), ctx)?.tipo, 'restaurar');
});

Deno.test('una pendiente sin señal espera al salon: Confirmar, tambien a su hora', () => {
  const ya = cita({ estado: 'pendiente', inicio: '2026-11-06T10:50:00', fin: '2026-11-06T11:50:00' });
  assertEquals(accionPrincipal(ya, { ahoraMs: AHORA, totalCents: 0 })?.etiqueta, 'Confirmar');
  assert(gestosDeCita(ya, { ahoraMs: AHORA }).includes('llegada'));
});

Deno.test('con señal sin pagar lo util es el enlace, y confirmar queda a un gesto', () => {
  const p = cita({ estado: 'pendiente' });
  assertEquals(accionPrincipal(p, { ahoraMs: AHORA, totalCents: 0, senalPendiente: true })?.tipo, 'enlace_senal');
  assert(gestosDeCita(p, { ahoraMs: AHORA, senalPendiente: true }).includes('confirmar'));
});

Deno.test('una reserva que entra sola se puede rechazar', () => {
  const p = cita({ estado: 'pendiente' });
  const gestos = gestosDeCita(p, { ahoraMs: AHORA, reservaEntrante: true });
  assert(gestos.includes('rechazar'));
  assertEquals(gestos.includes('cancelar'), false);
});

Deno.test('lo apuntado en el salon se cancela, no se rechaza', () => {
  const gestos = gestosDeCita(cita({ estado: 'pendiente' }), { ahoraMs: AHORA });
  assert(gestos.includes('cancelar'));
  assertEquals(gestos.includes('rechazar'), false);
});

Deno.test('no vino nunca es la accion principal: puede capturar una fianza', () => {
  const pasada = cita({ inicio: '2026-11-06T09:00:00', fin: '2026-11-06T10:00:00' });
  for (const estado of ['pendiente', 'confirmada', 'completada']) {
    const c = { ...pasada, estado };
    for (const totalCents of [0, 4500, null]) {
      const accion = accionPrincipal(c, { ahoraMs: AHORA, totalCents });
      assertEquals(accion?.tipo === ('no_vino' as string), false);
    }
    assert(gestosDeCita(c, { ahoraMs: AHORA }).includes('no_vino'));
  }
});

Deno.test('una confirmada de otro dia no empuja nada', () => {
  const otroDia = cita({ inicio: '2026-11-09T12:00:00', fin: '2026-11-09T13:00:00' });
  assertEquals(accionPrincipal(otroDia, { ahoraMs: AHORA, totalCents: 4500 }), null);
});

Deno.test('una sin confirmar de otro dia se puede confirmar', () => {
  const otroDia = cita({ estado: 'pendiente', inicio: '2026-11-09T12:00:00', fin: '2026-11-09T13:00:00' });
  assertEquals(accionPrincipal(otroDia, { ahoraMs: AHORA, totalCents: 4500 })?.tipo, 'confirmar');
});

Deno.test('sin importe conocido el boton no se inventa un numero', () => {
  assertEquals(
    accionPrincipal(cita({ cita_fases: enSilla }), { ahoraMs: AHORA, totalCents: null })?.etiqueta,
    'Cobrar',
  );
});

Deno.test('a cero euros: en el salon se termina, terminada no pide nada', () => {
  assertEquals(accionPrincipal(cita({ cita_fases: enSilla }), { ahoraMs: AHORA, totalCents: 0 })?.tipo, 'terminar');
  assertEquals(accionPrincipal(cita({ estado: 'completada' }), { ahoraMs: AHORA, totalCents: 0 }), null);
});

Deno.test('el segundo eslabon de una cadena no «llega», empieza', () => {
  const ctx = { ahoraMs: AHORA, totalCents: 0, eslabonPosterior: true };
  assertEquals(accionPrincipal(cita(), ctx)?.etiqueta, 'Empezar');
});

Deno.test('no vino solo se ofrece cuando ya es la hora', () => {
  assertEquals(gestosDeCita(cita(), { ahoraMs: AHORA }).includes('no_vino'), false);
  const ya = cita({ inicio: '2026-11-06T10:30:00', fin: '2026-11-06T11:30:00' });
  assertEquals(gestosDeCita(ya, { ahoraMs: AHORA }).includes('no_vino'), true);
});

Deno.test('retraso solo con la opcion activa y antes de empezar', () => {
  assertEquals(gestosDeCita(cita(), { ahoraMs: AHORA, retrasosActivo: true }).includes('retraso'), true);
  assertEquals(gestosDeCita(cita(), { ahoraMs: AHORA }).includes('retraso'), false);
  const ya = cita({ inicio: '2026-11-06T10:30:00', fin: '2026-11-06T11:30:00' });
  assertEquals(gestosDeCita(ya, { ahoraMs: AHORA, retrasosActivo: true }).includes('retraso'), false);
});

Deno.test('cancelar existe tambien sin confirmar: antes solo en confirmada', () => {
  assert(gestosDeCita(cita({ estado: 'pendiente' }), { ahoraMs: AHORA }).includes('cancelar'));
});

Deno.test('una cita cancelada o no presentada no tiene gestos, solo su accion', () => {
  assertEquals(gestosDeCita(cita({ estado: 'cancelada' }), { ahoraMs: AHORA }), []);
  assertEquals(gestosDeCita(cita({ estado: 'no_presentada' }), { ahoraMs: AHORA }), []);
});

Deno.test('lo cobrado y lo cerrado no se retoca', () => {
  assertEquals(citaEditable('cobrada'), false);
  assertEquals(citaEditable('cancelada'), false);
  assertEquals(citaEditable('no_vino'), false);
  assertEquals(citaEditable('en_salon'), true);
  assertEquals(citaEditable('terminada'), true);
});

Deno.test('fmtEuros quita los decimales que no aportan', () => {
  assertEquals(fmtEuros(4500), '45 €');
  assertEquals(fmtEuros(4550), '45,50 €');
  assertEquals(fmtEuros(0), '0 €');
});

Deno.test('primeraFase no depende del orden en que llegan', () => {
  assertEquals(primeraFase([{ orden: 3 }, { orden: 1 }, { orden: 2 }])?.orden, 1);
  assertEquals(primeraFase([]), null);
  assertEquals(primeraFase(null), null);
});
