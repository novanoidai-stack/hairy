import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { AJUSTES_POR_DEFECTO, leerAjustesAgenda, pasoDeSlot, vistaAlAbrir } from './ajustes.ts';

Deno.test('sin claves: los valores por defecto del inventario', () => {
  assertEquals(leerAjustesAgenda({}), AJUSTES_POR_DEFECTO);
  assertEquals(leerAjustesAgenda(null), AJUSTES_POR_DEFECTO);
  assertEquals(AJUSTES_POR_DEFECTO.solapamiento, 'siempre');
  assertEquals(AJUSTES_POR_DEFECTO.pasoMin, 15);
  assertEquals(AJUSTES_POR_DEFECTO.compactarVacias, false);
  assertEquals(AJUSTES_POR_DEFECTO.mostrarFueraDeHorario, false);
  assertEquals(AJUSTES_POR_DEFECTO.alertaReposo, false);
  assertEquals(AJUSTES_POR_DEFECTO.retrasoGraceMin, 10);
  assertEquals(AJUSTES_POR_DEFECTO.noShowGraceMin, 15);
  assertEquals(AJUSTES_POR_DEFECTO.contadorRetraso, true);
});

Deno.test('slotInterval: mismo reparto que reglas_reserva en BD', () => {
  assertEquals(pasoDeSlot(15), 15);
  assertEquals(pasoDeSlot('15'), 15);
  assertEquals(pasoDeSlot(30), 30);
  assertEquals(pasoDeSlot(60), 30);
  assertEquals(pasoDeSlot('60'), 30);
  assertEquals(pasoDeSlot(10), 15);
  assertEquals(pasoDeSlot(undefined), 15);
});

Deno.test('los valores de la pantalla de ajustes se entienden', () => {
  const a = leerAjustesAgenda({
    defaultView: 'semana',
    startOfWeek: 'dom',
    showOutsideHours: true,
    compactEmpty: true,
    solapamiento: 'nunca',
    alertaReposo: true,
    alertaReposoUmbral: 4,
    retrasoGrace: 5,
    noShowGrace: 30,
    contadorRetraso: false,
  });
  assertEquals(a, {
    vistaInicial: 'week',
    primerDiaSemana: 0,
    mostrarFueraDeHorario: true,
    compactarVacias: true,
    pasoMin: 15,
    solapamiento: 'nunca',
    alertaReposo: true,
    alertaReposoUmbral: 4,
    retrasoGraceMin: 5,
    noShowGraceMin: 30,
    contadorRetraso: false,
  });
});

Deno.test('un valor roto cae en el defecto, no revienta', () => {
  const a = leerAjustesAgenda({ solapamiento: 'quiza', retrasoGrace: 'mucho', noShowGrace: -3, defaultView: 42, alertaReposoUmbral: 0 });
  assertEquals(a.solapamiento, 'siempre');
  assertEquals(a.retrasoGraceMin, 10);
  assertEquals(a.noShowGraceMin, 15);
  assertEquals(a.vistaInicial, 'day');
  assertEquals(a.alertaReposoUmbral, 1);
});

Deno.test('la vista elegida en este dispositivo manda sobre la del salon', () => {
  const salon = leerAjustesAgenda({ defaultView: 'mes' });
  assertEquals(vistaAlAbrir(null, salon), 'month');
  assertEquals(vistaAlAbrir('week', salon), 'week');
  assertEquals(vistaAlAbrir('rara', salon), 'month');
});
