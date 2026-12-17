import { assertEquals } from 'jsr:@std/assert';
import { citasResolubles, limpiarBorrador, prepararSalon, tareasDe, type EscrituraInicio, type TareaId } from './guardar';
import { borradorVacio } from './borrador';
import { clientaNueva, personaNueva, servicioNuevo } from './lectura';
import type { Borrador, CitaBorrador } from './tipos';

function escritura(sobre: Partial<EscrituraInicio> = {}): EscrituraInicio & { llamadas: string[] } {
  const llamadas: string[] = [];
  const nota = (n: string) => llamadas.push(n);
  return {
    llamadas,
    guardarSalon: async () => { nota('salon'); },
    guardarServicios: async (f) => { nota('servicios'); return Object.fromEntries(f.map((s) => [s.nombre, `db-${s.nombre}`])); },
    guardarEquipo: async (p) => {
      nota('equipo');
      return { ids: Object.fromEntries(p.map((x) => [x.id, x.dbId ?? `db-${x.nombre}`])), nuevas: p.filter((x) => !x.dbId).map((x) => x.id) };
    },
    guardarHorario: async () => { nota('horario'); },
    guardarClientas: async (c) => { nota('clientas'); return Object.fromEntries(c.map((x) => [x.id, `db-${x.nombre}`])); },
    guardarCitas: async (c) => { nota('citas'); return { creadas: Object.fromEntries(c.map((x) => [x.cita.id, `db-${x.cita.id}`])), descartadas: 0 }; },
    activarEnlace: async () => { nota('enlace'); return { slug: 'salon-ana' }; },
    ...sobre,
  };
}

const cita = (p: Partial<CitaBorrador> = {}): CitaBorrador => ({
  id: 'c1', clienta: 'Ana', telefono: '', servicio: 'Corte', profesional: '', fecha: '2026-11-07', hora: '10:00', elegida: true, ...p,
});

const lleno = (): Borrador => ({
  ...borradorVacio(),
  salon: { ...borradorVacio().salon, nombre: 'Salón Ana' },
  personas: [personaNueva('Ana', true)],
  servicios: [servicioNuevo({ nombre: 'Corte', precio: 15 })],
  horarioTocado: true,
});

Deno.test('todo se guarda en un orden que respeta las dependencias', async () => {
  const e = escritura();
  const r = await prepararSalon({ ...lleno(), clientas: [clientaNueva({ nombre: 'Ana' })], citas: [cita()] }, e);
  assertEquals(r.fallo, null);
  assertEquals(e.llamadas, ['salon', 'servicios', 'equipo', 'horario', 'clientas', 'citas', 'enlace']);
  assertEquals(r.slug, 'salon-ana');
});

Deno.test('los ids vuelven al borrador: la segunda vuelta actualiza, no duplica', async () => {
  const r = await prepararSalon(lleno(), escritura());
  assertEquals(r.borrador.servicios[0].dbId, 'db-Corte');
  assertEquals(r.borrador.personas[0].dbId, 'db-Ana');
});

Deno.test('una tarea rota para aqui, dice cual fue y conserva lo hecho', async () => {
  const avisos: [TareaId, string][] = [];
  const e = escritura({ guardarEquipo: async () => { throw new Error('limite_profesionales'); } });
  const r = await prepararSalon(lleno(), e, (t, s) => avisos.push([t, s]));
  assertEquals(r.fallo?.tarea, 'equipo');
  assertEquals(r.borrador.servicios[0].dbId, 'db-Corte');
  assertEquals(avisos.at(-1), ['equipo', 'fallo']);
  assertEquals(e.llamadas.includes('enlace'), false);
});

Deno.test('reintentar tras el fallo termina lo que faltaba', async () => {
  let cae = true;
  const e = escritura({
    guardarHorario: async () => {
      if (cae) { cae = false; throw new Error('Failed to fetch'); }
    },
  });
  const r1 = await prepararSalon(lleno(), e);
  assertEquals(r1.fallo?.tarea, 'horario');
  const r2 = await prepararSalon(r1.borrador, e);
  assertEquals(r2.fallo, null);
  assertEquals(r2.slug, 'salon-ana');
});

Deno.test('sin nada contestado se guarda el salon y su enlace', async () => {
  const e = escritura();
  await prepararSalon({ ...borradorVacio(), salon: { ...borradorVacio().salon, nombre: 'Salón Ana' } }, e);
  assertEquals(e.llamadas, ['salon', 'enlace']);
});

Deno.test('una persona nueva siempre recibe horario, aunque nadie lo tocase', async () => {
  const e = escritura();
  await prepararSalon({ ...lleno(), horarioTocado: false }, e);
  assertEquals(e.llamadas.includes('horario'), true);
});

Deno.test('volver a guardar sin tocar nada no pisa el horario de quien ya lo tenia', async () => {
  const e = escritura();
  const b = { ...lleno(), horarioTocado: false, personas: [{ ...personaNueva('Ana', true), dbId: 'db-Ana' }] };
  await prepararSalon(b, e);
  assertEquals(e.llamadas.includes('horario'), false);
});

Deno.test('al cambiar el horario solo se reemplaza el de quien dio de alta Inicio', async () => {
  let recibido: { id: string; reemplazar: boolean }[] = [];
  const e = escritura({ guardarHorario: async (_s, p) => { recibido = p; } });
  const b = { ...lleno(), personas: [{ ...personaNueva('Vieja'), dbId: 'db-Vieja' }, personaNueva('Nueva')] };
  await prepararSalon(b, e);
  assertEquals(recibido, [{ id: 'db-Vieja', reemplazar: false }, { id: 'db-Nueva', reemplazar: true }]);
});

Deno.test('lo quitado despues de guardar se avisa una vez y no se repite', async () => {
  let quitados: string[] = [];
  const e = escritura({ guardarServicios: async (_f, q) => { quitados = q; return {}; } });
  const r = await prepararSalon({ ...lleno(), quitados: { servicios: ['s9'], personas: [] } }, e);
  assertEquals(quitados, ['s9']);
  assertEquals(r.borrador.quitados.servicios, []);
});

Deno.test('las clientas guardadas salen del borrador y se quedan en un numero', async () => {
  const r = await prepararSalon({ ...lleno(), clientas: [clientaNueva({ nombre: 'Ana' })] }, escritura());
  assertEquals(r.borrador.clientas, []);
  assertEquals(r.borrador.clientasGuardadas, 1);
});

Deno.test('con una sola persona y un solo servicio la cita no tiene duda', () => {
  const b = {
    ...lleno(),
    servicios: [{ ...servicioNuevo({ nombre: 'Corte' }), dbId: 's1' }],
    personas: [{ ...personaNueva('Ana'), dbId: 'p1' }],
    citas: [cita({ servicio: 'Algo raro', profesional: 'Quien sea' })],
  };
  assertEquals(citasResolubles(b).listas.length, 1);
});

Deno.test('con varias opciones, lo que no se reconoce se cuenta y no se inventa', () => {
  const b = {
    ...lleno(),
    servicios: [{ ...servicioNuevo({ nombre: 'Corte' }), dbId: 's1' }, { ...servicioNuevo({ nombre: 'Tinte' }), dbId: 's2' }],
    personas: [{ ...personaNueva('Ana'), dbId: 'p1' }, { ...personaNueva('Eva'), dbId: 'p2' }],
    citas: [cita({ servicio: 'Masaje', profesional: 'Eva' }), cita({ id: 'c2', servicio: 'Tinte', profesional: 'Eva' })],
  };
  const r = citasResolubles(b);
  assertEquals(r.sinResolver, 1);
  assertEquals(r.listas.map((c) => c.servicioId), ['s2']);
});

Deno.test('una cita desmarcada o ya guardada no se toca', () => {
  const b = {
    ...lleno(),
    servicios: [{ ...servicioNuevo({ nombre: 'Corte' }), dbId: 's1' }],
    personas: [{ ...personaNueva('Ana'), dbId: 'p1' }],
    citas: [cita({ elegida: false }), cita({ id: 'c2', dbId: 'x' })],
  };
  assertEquals(citasResolubles(b), { listas: [], sinResolver: 0 });
});

Deno.test('una fila a medio escribir no llega a ninguna tabla', async () => {
  let clientas = -1;
  let servicios = -1;
  const e = escritura({
    guardarClientas: async (c) => { clientas = c.length; return {}; },
    guardarServicios: async (f) => { servicios = f.length; return {}; },
  });
  await prepararSalon({
    ...lleno(),
    clientas: [clientaNueva({ nombre: 'Eva' }), clientaNueva({ nombre: '   ' })],
    servicios: [servicioNuevo({ nombre: 'Corte', precio: 15 }), servicioNuevo({ nombre: '' })],
  }, e);
  assertEquals([clientas, servicios], [1, 1]);
});

Deno.test('dos servicios con el mismo nombre no rompen el guardado', () => {
  const b = limpiarBorrador({ ...lleno(), servicios: [servicioNuevo({ nombre: 'Corte', precio: 15 }), servicioNuevo({ nombre: 'Corte ', precio: 20 })] });
  assertEquals(b.servicios.map((s) => s.precio), [15]);
});

Deno.test('una duracion a cero no se guarda', () => {
  assertEquals(limpiarBorrador({ ...lleno(), servicios: [servicioNuevo({ nombre: 'Corte', minutos: 0 })] }).servicios[0].minutos, 30);
});

Deno.test('las tareas que se ensenan son las que se van a hacer', () => {
  assertEquals(tareasDe({ ...borradorVacio() }), ['salon', 'enlace']);
  assertEquals(tareasDe(lleno()), ['salon', 'servicios', 'equipo', 'horario', 'enlace']);
});
