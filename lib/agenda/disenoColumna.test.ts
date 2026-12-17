import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  ALTO_MIN_PX,
  ANCHO_MUERTA_PX,
  cssMedida,
  disenarColumna,
  pxMedida,
} from './disenoColumna.ts';
import { escalaDelDia, escalaLineal } from './escala.ts';
import { cita, DIA, tinte } from './fixturesAgenda.ts';
import type { RangoDia } from './tiempo.ts';

const rango: RangoDia = { iniMin: 540, finMin: 1200 };
const geo = { dia: DIA, escala: escalaLineal(rango, 96) };

Deno.test('una hora de cita mide lo que mide una hora de rejilla', () => {
  const [b] = disenarColumna([cita('a', '10:00', '11:00')], geo);
  assertEquals(b.topPx, 96);
  assertEquals(b.altoPx, 96);
});

Deno.test('la densidad escala todo', () => {
  const [b] = disenarColumna([cita('a', '10:00', '11:00')], { dia: DIA, escala: escalaLineal(rango, 64) });
  assertEquals(b.topPx, 64);
  assertEquals(b.altoPx, 64);
});

Deno.test('con horas comprimidas la cita sigue cayendo a su hora', () => {
  const escala = escalaDelDia({ rango, pxHora: 96, compactar: true, ocupados: [[840, 900]] });
  const [b] = disenarColumna([cita('a', '14:00', '15:00')], { dia: DIA, escala });
  // De 9 a 14 son cinco horas vacias a 24 px.
  assertEquals(b.topPx, 5 * 24);
  assertEquals(b.altoPx, 96);
});

Deno.test('duracion cero y 5 minutos: alto minimo para poder pulsarlas', () => {
  const [cero] = disenarColumna([cita('a', '10:00', '10:00')], geo);
  assertEquals(cero.altoPx, ALTO_MIN_PX);
  const [cinco] = disenarColumna([cita('b', '10:00', '10:05')], { dia: DIA, escala: escalaLineal(rango, 64) });
  assertEquals(cinco.altoPx, ALTO_MIN_PX);
});

Deno.test('cita que cruza el cierre: se pinta entera si el rango la contiene', () => {
  const [b] = disenarColumna([cita('a', '19:30', '21:00')], {
    dia: DIA,
    escala: escalaLineal({ iniMin: 540, finMin: 1260 }, 96),
  });
  assertEquals(b.altoPx, 144);
});

Deno.test('cita que cruza la medianoche: se corta en el borde del dia', () => {
  const siguiente = new Date(DIA);
  siguiente.setDate(siguiente.getDate() + 1);
  siguiente.setHours(1, 0, 0, 0);
  const c = cita('a', '23:00', '23:30', { fin: siguiente.toISOString() });
  const [b] = disenarColumna([c], { dia: DIA, escala: escalaLineal({ iniMin: 540, finMin: 1440 }, 96) });
  assertEquals(b.altoPx, 96);
});

Deno.test('tramos: posiciones relativas a la tarjeta', () => {
  const [b] = disenarColumna([tinte('a', '10:00', '10:30', '11:30', '12:00')], geo);
  assertEquals(b.tramos.map((t) => [t.tipo, t.topPx, t.altoPx]), [
    ['activa', 0, 48],
    ['reposo', 48, 96],
    ['activa', 144, 48],
  ]);
  assert(b.hayReposo);
  assertEquals(b.altoTextoPx, 48);
});

Deno.test('una cita anidada queda DENTRO del reposo de su host', () => {
  const bloques = disenarColumna(
    [tinte('h', '10:00', '10:30', '11:30', '12:00'), cita('n', '10:40', '11:10')],
    geo,
  );
  const h = bloques.find((b) => b.id === 'h')!;
  const n = bloques.find((b) => b.id === 'n')!;
  const ancho = 240;
  assert(pxMedida(n.izq, ancho) > pxMedida(h.izq, ancho));
  assert(pxMedida(n.izq, ancho) + pxMedida(n.ancho, ancho) < pxMedida(h.izq, ancho) + pxMedida(h.ancho, ancho));
  assert(n.topPx >= h.topPx + h.tramos[1].topPx);
});

Deno.test('dos citas a la vez en un reposo no se pisan entre ellas', () => {
  const bloques = disenarColumna(
    [
      tinte('h', '10:00', '10:30', '11:30', '12:00'),
      cita('x', '10:40', '11:10'),
      cita('y', '10:45', '11:15'),
    ],
    geo,
  );
  const x = bloques.find((b) => b.id === 'x')!;
  const y = bloques.find((b) => b.id === 'y')!;
  assert(pxMedida(x.izq, 240) + pxMedida(x.ancho, 240) <= pxMedida(y.izq, 240));
});

Deno.test('carriles: no se salen de la columna ni se pisan', () => {
  const bloques = disenarColumna(
    [cita('a', '10:00', '11:00'), cita('b', '10:00', '11:00'), cita('c', '10:00', '11:00')],
    geo,
  );
  const ancho = 300;
  const ordenados = [...bloques].sort((p, q) => pxMedida(p.izq, ancho) - pxMedida(q.izq, ancho));
  for (let i = 0; i < 2; i++) {
    assert(pxMedida(ordenados[i].izq, ancho) + pxMedida(ordenados[i].ancho, ancho) <= pxMedida(ordenados[i + 1].izq, ancho));
  }
  const ultimo = ordenados[2];
  assert(pxMedida(ultimo.izq, ancho) + pxMedida(ultimo.ancho, ancho) <= ancho);
});

Deno.test('cancelada que comparte hora con una viva: se arrincona como un filo', () => {
  const bloques = disenarColumna(
    [cita('viva', '10:00', '11:00'), cita('m', '10:00', '11:00', { estado: 'cancelada' })],
    geo,
  );
  const m = bloques.find((b) => b.id === 'm')!;
  assert(m.arrinconada);
  assertEquals(pxMedida(m.ancho, 300), ANCHO_MUERTA_PX);
  const viva = bloques.find((b) => b.id === 'viva')!;
  assertEquals(viva.ancho.frac, 1);
});

Deno.test('no vino sin nadie encima: se ve entera', () => {
  const [m] = disenarColumna([cita('m', '10:00', '11:00', { estado: 'no_presentada' })], geo);
  assert(!m.arrinconada);
  assertEquals(m.ancho.frac, 1);
});

Deno.test('cssMedida produce un calc valido', () => {
  assertEquals(cssMedida({ frac: 0.5, px: 3 }), 'calc(50.0000% + 3.00px)');
});

Deno.test('12 profesionales: cada columna se calcula sin depender de las demas', () => {
  const profesionales = Array.from({ length: 12 }, (_, i) => `p${i}`);
  const columnas = profesionales.map((p) =>
    disenarColumna([cita(`c-${p}`, '10:00', '11:00', { profesional_id: p })], geo),
  );
  assertEquals(columnas.flat().length, 12);
  assert(columnas.every(([b]) => b.ancho.frac === 1));
});

Deno.test('5 minutos: el fondo llega hasta el pie de la tarjeta', () => {
  const [b] = disenarColumna([cita('a', '10:00', '10:05')], geo);
  const ultimo = b.tramos[b.tramos.length - 1];
  assertEquals(ultimo.topPx + ultimo.altoPx, b.altoPx);
});

Deno.test('columna estrecha: la cita de dentro de un reposo conserva casi todo el ancho', () => {
  const citas = [tinte('h', '10:00', '10:30', '11:30', '12:00'), cita('d', '10:40', '11:10')];
  const normal = disenarColumna(citas, geo).find((b) => b.id === 'd') as any;
  const estrecha = disenarColumna(citas, { ...geo, estrecha: true }).find((b) => b.id === 'd') as any;
  assertEquals(normal.anidada, true);
  assertEquals(estrecha.anidada, true);
  // En un carril de 24 pixeles la sangria normal la dejaria sin ancho.
  assert(pxMedida(normal.ancho, 24) < 4);
  assert(pxMedida(estrecha.ancho, 24) >= 16);
});
