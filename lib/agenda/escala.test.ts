import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { escalaDelDia, escalaLineal, lineasDeEscala, minutoDePx, pxDeMinuto, pxHoraComprimida } from './escala.ts';

const rango = { iniMin: 540, finMin: 1200 };

Deno.test('lineal: una recta', () => {
  const e = escalaLineal(rango, 96);
  assertEquals(e.alto, 11 * 96);
  assertEquals(pxDeMinuto(e, 600), 96);
  assertEquals(minutoDePx(e, 96), 600);
});

Deno.test('fuera del rango se queda en los bordes', () => {
  const e = escalaLineal(rango, 96);
  assertEquals(pxDeMinuto(e, 0), 0);
  assertEquals(pxDeMinuto(e, 1400), e.alto);
  assertEquals(minutoDePx(e, -10), 540);
  assertEquals(minutoDePx(e, e.alto + 10), 1200);
});

Deno.test('compactEmpty apagado: lineal aunque este vacia', () => {
  const e = escalaDelDia({ rango, pxHora: 96, compactar: false, ocupados: [] });
  assertEquals(e.alto, 11 * 96);
});

Deno.test('compactEmpty: las horas vacias encogen, las ocupadas no', () => {
  const e = escalaDelDia({ rango, pxHora: 96, compactar: true, ocupados: [[720, 780]] });
  assertEquals(e.tramos.map((t) => [t.iniMin, t.finMin, t.comprimido]), [
    [540, 720, true],
    [720, 780, false],
    [780, 1200, true],
  ]);
  assertEquals(e.alto, 3 * 24 + 96 + 7 * 24);
});

Deno.test('compactEmpty: una hora suelta entre dos citas no se toca', () => {
  const e = escalaDelDia({ rango, pxHora: 96, compactar: true, ocupados: [[540, 600], [660, 1200]] });
  assertEquals(e.tramos.every((t) => !t.comprimido), true);
});

Deno.test('compactEmpty: la hora en curso nunca se comprime', () => {
  const e = escalaDelDia({ rango, pxHora: 96, compactar: true, ocupados: [], ahoraMin: 725 });
  const t = e.tramos.find((x) => 725 >= x.iniMin && 725 < x.finMin);
  assertEquals(t?.comprimido, false);
});

Deno.test('una cita que empieza a mitad de hora mantiene su hora entera sin comprimir', () => {
  const e = escalaDelDia({ rango, pxHora: 96, compactar: true, ocupados: [[735, 750]] });
  const t = e.tramos.find((x) => 735 >= x.iniMin && 735 < x.finMin);
  assertEquals(t?.comprimido, false);
});

Deno.test('ida y vuelta con tramos comprimidos', () => {
  const e = escalaDelDia({ rango, pxHora: 96, compactar: true, ocupados: [[720, 780]] });
  for (const min of [545, 600, 719, 720, 750, 781, 1100]) {
    assert(Math.abs(minutoDePx(e, pxDeMinuto(e, min)) - min) < 0.001);
  }
});

Deno.test('la altura comprimida siempre deja leer la etiqueta', () => {
  assertEquals(pxHoraComprimida(64), 18);
  assertEquals(pxHoraComprimida(96), 24);
});

Deno.test('lineas: una por hora y media, sin medias en lo comprimido', () => {
  const lineal = lineasDeEscala(escalaLineal({ iniMin: 540, finMin: 660 }, 96));
  assertEquals(lineal.map((l) => [l.min, l.hora]), [[540, true], [570, false], [600, true], [630, false]]);
  assertEquals(lineal[0].etiqueta, '09:00');
  const comprimida = lineasDeEscala(escalaDelDia({ rango: { iniMin: 540, finMin: 660 }, pxHora: 96, compactar: true, ocupados: [] }));
  assertEquals(comprimida.map((l) => l.min), [540, 600]);
});
