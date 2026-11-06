import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { agregarCartera, enriquecer, type FilaCartera } from './cartera.ts';
import { construirRecordatorios, paraHoy, resultadoContactos, totalRecordatorios } from './recordatorios.ts';

const HOY = new Date(2026, 10, 6, 11, 30);
const vacia = agregarCartera([{
  id: 'x', nombre: 'x', telefono: null, email: null, fecha_nacimiento: null, alergias: null, etiquetas: [], bloqueado: false,
  frecuencia_dias: null, total_visitas: 0, primera_visita: null, ultima_visita: null, ticket_medio: null, created_at: null,
}], [], [], [], HOY)[0];
const clienta = (id: string, extra: Partial<FilaCartera>) =>
  enriquecer({ ...vacia, id, nombre: id, telefono: '+34600000000', ...extra }, HOY);

const toca = (id: string, ultima: string, extra: Partial<FilaCartera> = {}) =>
  clienta(id, { ultima_visita: ultima, frecuencia_dias: 30, visitas: 8, ...extra });

Deno.test('le toca: su ritmo se ha cumplido y no tiene cita', () => {
  const cola = construirRecordatorios([toca('a', '2026-10-05')], HOY);
  assertEquals(cola.le_toca.map((r) => r.cliente.id), ['a']);
  assertEquals(cola.le_toca[0].detalle, 'Lleva 32 días, suele venir cada 30');
});

Deno.test('con cita pendiente no hay nada que recordar', () => {
  const cola = construirRecordatorios([toca('a', '2026-10-05', { proxima_inicio: '2026-11-20T10:00:00Z' })], HOY);
  assertEquals(totalRecordatorios(cola), 0);
});

Deno.test('sin telefono no se le puede escribir', () => {
  assertEquals(totalRecordatorios(construirRecordatorios([toca('a', '2026-10-05', { telefono: null })], HOY)), 0);
});

Deno.test('ni las bloqueadas ni las anonimizadas entran en la cola', () => {
  assertEquals(totalRecordatorios(construirRecordatorios([toca('a', '2026-10-05', { bloqueado: true })], HOY)), 0);
  assertEquals(totalRecordatorios(construirRecordatorios([toca('a', '2026-10-05', { nombre: 'Cliente anonimizado' })], HOY)), 0);
});

Deno.test('la ficha generica de sin cita no entra aunque acumule visitas', () => {
  assertEquals(totalRecordatorios(construirRecordatorios([toca('a', '2026-10-05', { frecuencia_dias: 1, visitas: 200 })], HOY)), 0);
});

Deno.test('quien se ha ido del todo sale de la cola: no se insiste para siempre', () => {
  assertEquals(totalRecordatorios(construirRecordatorios([toca('a', '2026-01-01')], HOY)), 0);
});

Deno.test('se va: ordenadas por lo que valen', () => {
  const cola = construirRecordatorios([
    toca('barata', '2026-09-01', { ticket_medio_cents: 2000 }),
    toca('cara', '2026-09-01', { ticket_medio_cents: 9000 }),
  ], HOY);
  assertEquals(cola.se_va.map((r) => r.cliente.id), ['cara', 'barata']);
});

Deno.test('le toca: primero a quien se le acaba de pasar la fecha', () => {
  const cola = construirRecordatorios([toca('tarde', '2026-09-28'), toca('justa', '2026-10-07')], HOY);
  assertEquals(cola.le_toca.map((r) => r.cliente.id), ['justa', 'tarde']);
});

Deno.test('nueva: vino una vez y lleva semanas sin volver', () => {
  const cola = construirRecordatorios([
    clienta('si', { ultima_visita: '2026-10-01', visitas: 1 }),
    clienta('pronto', { ultima_visita: '2026-10-30', visitas: 1 }),
    clienta('tarde', { ultima_visita: '2026-06-01', visitas: 1 }),
    clienta('dos', { ultima_visita: '2026-10-01', visitas: 2 }),
  ], HOY);
  assertEquals(cola.nueva.map((r) => r.cliente.id), ['si']);
  assertEquals(cola.nueva[0].detalle, 'Vino hace 36 días y no ha vuelto');
});

Deno.test('el cumpleanos gana a cualquier otro motivo y una clienta sale una sola vez', () => {
  const cola = construirRecordatorios([toca('a', '2026-10-05', { fecha_nacimiento: '1990-11-08' })], HOY);
  assertEquals(cola.cumple.length, 1);
  assertEquals(cola.le_toca.length, 0);
  assertEquals(cola.cumple[0].detalle, 'En 2 días');
});

Deno.test('el cumpleanos entra aunque tenga cita', () => {
  const cola = construirRecordatorios([toca('a', '2026-10-05', { fecha_nacimiento: '1990-11-06', proxima_inicio: '2026-11-20T10:00:00Z' })], HOY);
  assertEquals(cola.cumple[0].detalle, 'Hoy');
});

Deno.test('a quien ya se le ha escrito se la deja tranquila unos dias', () => {
  const c = [toca('a', '2026-10-05')];
  assertEquals(totalRecordatorios(construirRecordatorios(c, HOY, [{ cliente_id: 'a', created_at: '2026-11-01T10:00:00Z' }])), 0);
  assertEquals(totalRecordatorios(construirRecordatorios(c, HOY, [{ cliente_id: 'a', created_at: '2026-10-01T10:00:00Z' }])), 1);
});

Deno.test('posponer manda sobre el silencio normal', () => {
  const c = [toca('a', '2026-10-05')];
  const contacto = { cliente_id: 'a', created_at: '2026-10-01T10:00:00Z', posponer_hasta: '2026-12-01' };
  assertEquals(totalRecordatorios(construirRecordatorios(c, HOY, [contacto])), 0);
});

Deno.test('de varios contactos cuenta el ultimo', () => {
  const c = [toca('a', '2026-10-05')];
  assertEquals(totalRecordatorios(construirRecordatorios(c, HOY, [
    { cliente_id: 'a', created_at: '2026-11-03T10:00:00Z' },
    { cliente_id: 'a', created_at: '2026-09-01T10:00:00Z' },
  ])), 0);
});

Deno.test('volvio quien vino o reservo despues de escribirle', () => {
  const r = resultadoContactos(
    [
      { cliente_id: 'vino', created_at: '2026-10-01T10:00:00Z' },
      { cliente_id: 'reservo', created_at: '2026-10-01T10:00:00Z' },
      { cliente_id: 'nada', created_at: '2026-10-01T10:00:00Z' },
      { cliente_id: 'borrada', created_at: '2026-10-01T10:00:00Z' },
    ],
    [
      clienta('vino', { ultima_visita: '2026-10-20' }),
      clienta('reservo', { ultima_visita: '2026-06-01', proxima_inicio: '2026-11-20T10:00:00Z' }),
      clienta('nada', { ultima_visita: '2026-06-01' }),
    ],
  );
  assertEquals(r, { escritas: 4, volvieron: 2 });
});

Deno.test('para hoy solo cuenta lo que se puede hacer hoy', () => {
  const muchas = Array.from({ length: 40 }, (_, i) => toca(`a${i}`, '2026-10-05'));
  const cola = construirRecordatorios(muchas, HOY);
  assertEquals(totalRecordatorios(cola), 40);
  assertEquals(paraHoy(cola), 5);
});
