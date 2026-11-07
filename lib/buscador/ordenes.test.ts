// Ejecutar: deno test --allow-read --allow-env --sloppy-imports --no-check lib/buscador
import { assert, assertEquals } from 'jsr:@std/assert@1';
import { diaEnPalabras, hora24, leerFecha } from './fechaHora.ts';
import { interpretarOrden, proponerBloqueo, resolverBloquear, resolverMover, type ContextoOrden, type Orden } from './ordenes.ts';

// Viernes 6 de noviembre de 2026, 10:00.
const ahora = new Date(2026, 10, 6, 10, 0);
const mover = (s: string) => interpretarOrden(s, ahora) as Extract<Orden, { tipo: 'mover' }>;
const bloquear = (s: string) => interpretarOrden(s, ahora) as Extract<Orden, { tipo: 'bloquear' }>;
const ymd = (d: Date | null) => (d ? `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}` : null);

Deno.test('fechas en palabras', () => {
  const f = (s: string) => ymd(leerFecha(s, ahora)?.fecha ?? null);
  assertEquals(f('hoy'), '2026-11-6');
  assertEquals(f('manana'), '2026-11-7');
  assertEquals(f('pasado manana'), '2026-11-8');
  assertEquals(f('el lunes'), '2026-11-9');
  assertEquals(f('el viernes'), '2026-11-13');
  assertEquals(f('el 12'), '2026-11-12');
  assertEquals(f('el 3'), '2026-12-3');
  assertEquals(f('12 de noviembre'), '2026-11-12');
  assertEquals(f('3 de enero'), '2027-1-3');
  assertEquals(f('15/11'), '2026-11-15');
  assertEquals(f('nada'), null);
});

Deno.test('la hora ambigua de tarde es de tarde', () => {
  assertEquals(hora24({ h: 5, m: 0, ambigua: true }), { h: 17, m: 0 });
  assertEquals(hora24({ h: 9, m: 30, ambigua: true }), { h: 9, m: 30 });
  assertEquals(hora24({ h: 5, m: 0, ambigua: false }), { h: 5, m: 0 });
  assertEquals(hora24({ h: 1, m: 0, ambigua: true }, { h: 11, m: 0 }), { h: 13, m: 0 });
});

Deno.test('interpretar mover', () => {
  assertEquals(mover('Mueve a Marta a las 5').quien, 'marta');
  assertEquals(hora24(mover('Mueve a Marta a las 5').hora!), { h: 17, m: 0 });
  assertEquals(hora24(mover('mueve la cita de Marta Ruiz a las 17:30').hora!), { h: 17, m: 30 });
  assertEquals(mover('mueve la cita de Marta Ruiz a las 17:30').quien, 'marta ruiz');
  assertEquals(hora24(mover('pasa a Marta a las cinco y media').hora!), { h: 17, m: 30 });
  assertEquals(hora24(mover('pasa a Marta a las 6 menos cuarto').hora!), { h: 17, m: 45 });
  assertEquals(ymd(mover('cambia a Marta al viernes a las 10').fecha), '2026-11-13');
  assertEquals(mover('retrasa a Marta media hora').deltaMin, 30);
  assertEquals(mover('adelanta a Marta 15 minutos').deltaMin, -15);
  assertEquals(mover('mueve a Marta a las 5 con Carlos').profesional, 'carlos');
  assertEquals(mover('mueve a Marta de las 11 a las 5').desde?.h, 11);
  assertEquals(hora24(mover('mueve a Marta de las 11 a las 5').hora!), { h: 17, m: 0 });
  assertEquals(interpretarOrden('mueve las citas', ahora), null);
  assertEquals(interpretarOrden('¿cuánto llevo esta semana?', ahora), null);
});

Deno.test('interpretar bloquear', () => {
  const b = bloquear('Bloquea mañana de 10 a 12');
  assertEquals(ymd(b.fecha), '2026-11-7');
  assertEquals(hora24(b.desde!), { h: 10, m: 0 });
  assertEquals(hora24(b.hasta!, hora24(b.desde!)), { h: 12, m: 0 });
  const t = bloquear('bloquea hoy de 3 a 5 a Carlos comida');
  assertEquals(hora24(t.desde!), { h: 15, m: 0 });
  assertEquals(t.resto.includes('carlos'), true);
  assertEquals(bloquear('bloquea el viernes a las 12 una hora').duracionMin, 60);
  assertEquals(bloquear('bloquea mañana').desde, null);
  // "de la mañana" es parte de la hora, no el dia de mañana.
  const m = bloquear('bloquea de 9 de la mañana a 11 de la mañana');
  assertEquals(m.fecha, null);
  assertEquals(m.desde?.h, 9);
});

const base: ContextoOrden = {
  ahora,
  negocioId: 'n1',
  clientes: [
    { id: 'c1', nombre: 'Marta Ruiz', telefono: null },
    { id: 'c2', nombre: 'Marta Gil', telefono: null },
    { id: 'c3', nombre: 'Elena Soler', telefono: null },
    { id: 'c4', nombre: 'Rosa Vega', telefono: null },
  ],
  citas: [
    { id: 'a', inicio: new Date(2026, 10, 6, 11, 0).toISOString(), fin: new Date(2026, 10, 6, 11, 30).toISOString(), fin_activa: new Date(2026, 10, 6, 11, 30).toISOString(), fin_espera: new Date(2026, 10, 6, 11, 30).toISOString(), estado: 'confirmada', cliente_id: 'c3', servicio_id: 's', profesional_id: 'p1' },
    { id: 'b', inicio: new Date(2026, 10, 9, 12, 0).toISOString(), fin: new Date(2026, 10, 9, 12, 30).toISOString(), estado: 'pendiente', cliente_id: 'c1', servicio_id: 's', profesional_id: 'p1' },
    { id: 'c', inicio: new Date(2026, 10, 10, 12, 0).toISOString(), fin: new Date(2026, 10, 10, 12, 30).toISOString(), estado: 'pendiente', cliente_id: 'c2', servicio_id: 's', profesional_id: 'p2' },
    { id: 'd', inicio: new Date(2026, 10, 6, 16, 0).toISOString(), fin: new Date(2026, 10, 6, 16, 30).toISOString(), estado: 'confirmada', cliente_id: 'c4', servicio_id: 's', profesional_id: 'p1', grupo_id: 'g1' },
  ],
  profesionales: [{ id: 'p1', nombre: 'Laura', activo: true }, { id: 'p2', nombre: 'Carlos', activo: true }, { id: 'p3', nombre: 'Baja', activo: false }],
  alcance: 'all',
  miProfesionalId: null,
};

Deno.test('mover: propone desplazando todas las marcas', () => {
  const r = resolverMover(mover('mueve a Elena a las 5'), base);
  assertEquals(r.estado, 'mover');
  if (r.estado !== 'mover') return;
  assertEquals(new Date(r.propuesta.nuevo_inicio).getHours(), 17);
  assertEquals(new Date(r.propuesta.nuevo_fin).getMinutes(), 30);
  assertEquals(new Date(r.propuesta.nuevo_fin_activa!).getHours(), 17);
  assertEquals(r.propuesta.resumen, 'Mover a Elena Soler a las 17:00');
});

Deno.test('mover: dos personas con el mismo nombre se preguntan', () => {
  const r = resolverMover(mover('mueve a Marta a las 5'), base);
  assertEquals(r.estado, 'elegir-cita');
});

Deno.test('mover: sin nadie, sin citas, cadena, hora pasada y misma hora', () => {
  assertEquals(resolverMover(mover('mueve a Zoe a las 5'), base).estado, 'mensaje');
  const cadena = resolverMover(mover('mueve a Rosa a las 5'), base);
  assertEquals(cadena.estado, 'mensaje');
  if (cadena.estado === 'mensaje') assertEquals(cadena.citaId, 'd');
  assertEquals(resolverMover(mover('mueve a Elena a las 9 de la mañana'), base).estado, 'mensaje');
  assertEquals(resolverMover(mover('mueve a Elena a las 11'), base).estado, 'mensaje');
});

Deno.test('mover: una profesional solo mueve lo suyo', () => {
  const r = resolverMover(mover('mueve a Elena a las 5'), { ...base, alcance: 'self', miProfesionalId: 'p2' });
  assertEquals(r.estado, 'mensaje');
  assertEquals(resolverMover(mover('mueve a Elena a las 5'), { ...base, alcance: 'self', miProfesionalId: 'p1' }).estado, 'mover');
});

Deno.test('bloquear: sin saber a quien, pregunta; con nombre, propone', () => {
  assertEquals(resolverBloquear(bloquear('Bloquea mañana de 10 a 12'), base).estado, 'elegir-profesional');
  const r = resolverBloquear(bloquear('Bloquea a Carlos mañana de 10 a 12'), base);
  assertEquals(r.estado, 'bloquear');
  if (r.estado !== 'bloquear') return;
  assertEquals(r.propuestas[0].profesional_id, 'p2');
  assertEquals(r.propuestas[0].resumen, 'Bloquear a Carlos mañana de 10:00 a 12:00');
});

Deno.test('bloquear: un solo profesional o la propia agenda no preguntan', () => {
  const uno = { ...base, profesionales: [{ id: 'p1', nombre: 'Laura', activo: true }] };
  assertEquals(resolverBloquear(bloquear('Bloquea mañana de 10 a 12'), uno).estado, 'bloquear');
  const propia = resolverBloquear(bloquear('Bloquea mañana de 10 a 12'), { ...base, alcance: 'self', miProfesionalId: 'p1' });
  assertEquals(propia.estado, 'bloquear');
  assertEquals(resolverBloquear(bloquear('Bloquea a Carlos mañana de 10 a 12'), { ...base, alcance: 'self', miProfesionalId: 'p1' }).estado, 'mensaje');
});

Deno.test('bloquear: sin horas pide el formulario; el motivo elige el tipo', () => {
  assertEquals(resolverBloquear(bloquear('bloquea a Carlos mañana'), base).estado, 'faltan-horas');
  const r = resolverBloquear(bloquear('bloquea a Carlos mañana de 14 a 15 comida'), base);
  if (r.estado !== 'bloquear') throw new Error(r.estado);
  assertEquals(r.propuestas[0].tipo_bloqueo, 'descanso');
  assertEquals(r.propuestas[0].motivo, 'comida');
});

Deno.test('bloquear: avisa si hay citas debajo y sin dia entiende mañana si ya paso', () => {
  const r = proponerBloqueo(bloquear('bloquea hoy de 10:30 a 12'), [base.profesionales[0]], null, base);
  if (r.estado !== 'bloquear') throw new Error(r.estado);
  assert(r.aviso?.startsWith('Hay 1 cita'));
  assertEquals(r.propuestas[0].solapa, true);
  const pasada = proponerBloqueo(bloquear('bloquea de 8 a 9'), [base.profesionales[0]], null, base);
  if (pasada.estado !== 'bloquear') throw new Error(pasada.estado);
  assertEquals(new Date(pasada.propuestas[0].inicio).getDate(), 7);
});

Deno.test('dia en palabras', () => {
  assertEquals(diaEnPalabras(new Date(2026, 10, 6, 12), ahora), 'hoy');
  assertEquals(diaEnPalabras(new Date(2026, 10, 7, 12), ahora), 'mañana');
  assert(diaEnPalabras(new Date(2026, 10, 9, 12), ahora).startsWith('el lunes 9'));
});
