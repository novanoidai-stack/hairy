import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  alergiaQueImporta,
  colocarJuntoAlHueco,
  fraseAlergia,
  partesAlergia,
  etiquetaDeFase,
  fasesProvisionales,
  fraseHistorial,
  fronteraMovible,
  fronteraValida,
  relojDeFase,
} from './presentacionCita.ts';
import type { CitaFase } from './citaFases.ts';

const PANTALLA = { ancho: 1440, alto: 900, arriba: 52, derecha: 0 };
const PANEL = { ancho: 400, alto: 420 };

Deno.test('se abre a la derecha del hueco si cabe', () => {
  const r = colocarJuntoAlHueco({ x: 300, y: 300 }, PANEL, PANTALLA);
  assertEquals(r, { left: 316, top: 260, lado: 'derecha' });
});

Deno.test('cerca del borde derecho se abre a la izquierda', () => {
  const r = colocarJuntoAlHueco({ x: 1300, y: 300 }, PANEL, PANTALLA);
  assertEquals(r.lado, 'izquierda');
  assertEquals(r.left, 1300 - 16 - 400);
});

Deno.test('respeta el inspector abierto', () => {
  const r = colocarJuntoAlHueco({ x: 800, y: 300 }, PANEL, { ...PANTALLA, derecha: 420 });
  assertEquals(r.lado, 'izquierda');
});

Deno.test('nunca se sale por abajo ni se mete bajo la barra', () => {
  assertEquals(colocarJuntoAlHueco({ x: 300, y: 880 }, PANEL, PANTALLA).top, 900 - 420 - 12);
  assertEquals(colocarJuntoAlHueco({ x: 300, y: 10 }, PANEL, PANTALLA).top, 52 + 12);
});

Deno.test('si no cabe a ningun lado se centra en lo libre', () => {
  const r = colocarJuntoAlHueco({ x: 300, y: 300 }, PANEL, { ...PANTALLA, ancho: 600, derecha: 0 });
  assertEquals(r.left, 100);
});

Deno.test('un panel mas alto que la pantalla se queda bajo la barra', () => {
  const r = colocarJuntoAlHueco({ x: 300, y: 300 }, { ancho: 400, alto: 2000 }, PANTALLA);
  assertEquals(r.top, 64);
});

Deno.test('sin hueco se pega arriba a la derecha', () => {
  const r = colocarJuntoAlHueco(null, PANEL, PANTALLA);
  assertEquals(r.top, 64);
  assertEquals(r.left, 1440 - 12 - 400);
});

const PROFES = [{ id: 'p1', nombre: 'Laura' }, { id: 'p2', nombre: 'Marcos' }];

Deno.test('el historial no enseña uuids', () => {
  const r = fraseHistorial(
    { campo: 'profesional_id', valor_anterior: 'p1', valor_nuevo: 'p2', motivo: 'Edicion manual', created_at: '2026-11-06T10:00:00' },
    PROFES,
  );
  assertEquals(r.que, 'Profesional');
  assertEquals(r.detalle, 'Laura → Marcos');
  assertEquals(r.cuando, '06/11 10:00');
});

Deno.test('un profesional que ya no esta no enseña su uuid', () => {
  const r = fraseHistorial(
    { campo: 'profesional_id', valor_anterior: 'borrado', valor_nuevo: 'p1', created_at: '2026-11-06T10:00:00' },
    PROFES,
  );
  assertEquals(r.detalle, 'Otro profesional → Laura');
});

Deno.test('el historial no enseña fechas ISO', () => {
  const r = fraseHistorial(
    { campo: 'inicio', valor_anterior: '2026-11-06T10:00:00', valor_nuevo: '2026-11-06T10:30:00', created_at: '2026-11-06T09:00:00' },
    PROFES,
  );
  assertEquals(r.detalle, '06/11 10:00 → 06/11 10:30');
});

Deno.test('el estado se dice como en la app', () => {
  const r = fraseHistorial(
    { campo: 'estado', valor_anterior: 'pendiente', valor_nuevo: 'no_presentada', created_at: '2026-11-06T09:00:00' },
    PROFES,
  );
  assertEquals(r.detalle, 'Sin confirmar → No vino');
});

Deno.test('un motivo que aporta se conserva', () => {
  const r = fraseHistorial(
    { campo: 'estado', valor_nuevo: 'cancelada', motivo: 'Cierre del salón', created_at: '2026-11-06T09:00:00' },
    PROFES,
  );
  assertEquals(r.detalle, 'Cancelada · Cierre del salón');
});

Deno.test('un campo desconocido se enseña tal cual', () => {
  assertEquals(
    fraseHistorial({ campo: 'otro', valor_nuevo: 'x', created_at: '2026-11-06T09:00:00' }, PROFES).que,
    'otro',
  );
});

function fase(p: Partial<CitaFase> = {}): CitaFase {
  return { orden: 1, tipo: 'reposo', inicio: '2026-11-06T10:00:00', fin: '2026-11-06T10:30:00', ...p };
}

const T = (h: string) => new Date(`2026-11-06T${h}:00`).getTime();

Deno.test('reloj sin empezar', () => {
  assertEquals(relojDeFase(fase(), T('10:10')), { tipo: 'sin_empezar' });
});

Deno.test('reloj corriendo cuenta desde que se pulso, no desde el plan', () => {
  assertEquals(
    relojDeFase(fase({ iniciada_at: '2026-11-06T10:05:00' }), T('10:15')),
    { tipo: 'corriendo', transcurridoMin: 10, restanteMin: 20, planMin: 30 },
  );
});

Deno.test('reloj pasado de tiempo', () => {
  assertEquals(
    relojDeFase(fase({ iniciada_at: '2026-11-06T10:00:00' }), T('10:40')),
    { tipo: 'pasado', pasadoMin: 10, planMin: 30 },
  );
});

Deno.test('reloj cerrado con su desvio', () => {
  assertEquals(
    relojDeFase(fase({ iniciada_at: '2026-11-06T10:00:00', cerrada_at: '2026-11-06T10:35:00' }), T('11:00')),
    { tipo: 'cerrado', realMin: 35, desvioMin: 5, planMin: 30 },
  );
});

Deno.test('frontera: hace falta id y nadie en marcha a los lados', () => {
  const a = fase({ id: 'a', orden: 1, tipo: 'activa' });
  const b = fase({ id: 'b', orden: 2 });
  assertEquals(fronteraMovible([a, b], 0), true);
  assertEquals(fronteraMovible([a, b], 1), false);
  assertEquals(fronteraMovible([{ ...a, id: undefined }, b], 0), false);
  assertEquals(fronteraMovible([{ ...a, iniciada_at: '2026-11-06T10:00:00' }, b], 0), false);
  assertEquals(fronteraMovible([a, { ...b, iniciada_at: '2026-11-06T10:00:00' }], 0), false);
  assertEquals(
    fronteraMovible([{ ...a, iniciada_at: '2026-11-06T10:00:00', cerrada_at: '2026-11-06T10:20:00' }, b], 0),
    true,
  );
});

Deno.test('frontera: cinco minutos minimos a cada lado', () => {
  const a = fase({ inicio: '2026-11-06T10:00:00', fin: '2026-11-06T10:10:00' });
  const b = fase({ inicio: '2026-11-06T10:10:00', fin: '2026-11-06T10:20:00' });
  assertEquals(fronteraValida(a, b, -5) !== null, true);
  assertEquals(fronteraValida(a, b, -10), null);
  assertEquals(fronteraValida(a, b, 10), null);
});

Deno.test('fases provisionales con reposo y segundo tramo', () => {
  const f = fasesProvisionales({
    inicio: '2026-11-06T10:00:00',
    fin_activa: '2026-11-06T10:30:00',
    fin_espera: '2026-11-06T11:00:00',
    fin: '2026-11-06T11:30:00',
  });
  assertEquals(f.map((x) => x.tipo), ['activa', 'reposo', 'activa']);
});

Deno.test('fases provisionales sin reposo', () => {
  const f = fasesProvisionales({ inicio: '2026-11-06T10:00:00', fin: '2026-11-06T10:30:00' });
  assertEquals(f.length, 1);
  assertEquals(f[0].etiqueta, 'Servicio');
});

Deno.test('etiqueta de fase con tilde aunque la BD no la traiga', () => {
  assertEquals(etiquetaDeFase(fase({ etiqueta: 'Aplicacion' })), 'Aplicación');
  assertEquals(etiquetaDeFase(fase({ etiqueta: 'Reposo tecnico' })), 'Reposo técnico');
  assertEquals(etiquetaDeFase(fase({ etiqueta: 'Corte' })), 'Corte');
  assertEquals(etiquetaDeFase(fase({ etiqueta: null, tipo: 'reposo' })), 'Reposo');
  assertEquals(etiquetaDeFase(fase({ etiqueta: null, tipo: 'activa' })), 'Trabajo');
});

Deno.test('una alergia de verdad se enseña; «ninguna» no', () => {
  assertEquals(alergiaQueImporta('PPD. No aplicar decolorante.'), 'PPD. No aplicar decolorante.');
  assertEquals(alergiaQueImporta('Ninguna conocida.'), null);
  assertEquals(alergiaQueImporta('ninguna'), null);
  assertEquals(alergiaQueImporta('Sin alergias'), null);
  assertEquals(alergiaQueImporta('No'), null);
  assertEquals(alergiaQueImporta('  '), null);
  assertEquals(alergiaQueImporta(null), null);
  assertEquals(alergiaQueImporta('No tolera el amoniaco, usar sin'), 'No tolera el amoniaco, usar sin');
});

Deno.test('la frase de alergia no repite la palabra', () => {
  assertEquals(fraseAlergia('PPD'), 'Alergia: PPD');
  assertEquals(fraseAlergia('Alergia al niquel'), 'Alergia al niquel');
});

Deno.test('el aviso de alergia separa lo que tiene del detalle', () => {
  assertEquals(partesAlergia('PPD (parafenilendiamina). Prueba negativa el 12/03. No decolorar.'), {
    titular: 'Alergia: PPD (parafenilendiamina).',
    resto: 'Prueba negativa el 12/03. No decolorar.',
  });
  assertEquals(partesAlergia('Niquel'), { titular: 'Alergia: Niquel', resto: '' });
  // Una fecha con puntos no parte la frase.
  assertEquals(partesAlergia('Prueba del 12.03.2026 negativa').resto, '');
});
