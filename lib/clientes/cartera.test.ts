import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  agregarCartera, claveDia, contarFiltros, diaLocal, diasEntre, diasHastaCumple, enriquecer, euros, fiabilidadTexto,
  filtroDesdeUrl, haceTexto, momentoDe, ordenar, pasaFiltro, riesgoDe, ritmoFiable, ritmoTexto, tipoDe,
  type FilaCartera, type FilaCitaBase, type FilaClienteBase,
} from './cartera.ts';

const HOY = new Date(2026, 10, 6, 11, 30);

const base = (id: string, extra: Partial<FilaClienteBase> = {}): FilaClienteBase => ({
  id, nombre: id, telefono: null, email: null, fecha_nacimiento: null, alergias: null, etiquetas: [], bloqueado: false,
  frecuencia_dias: null, total_visitas: 0, primera_visita: null, ultima_visita: null, ticket_medio: null, created_at: null, ...extra,
});
const cita = (cliente: string, inicio: string, estado: string, extra: Partial<FilaCitaBase> = {}): FilaCitaBase => ({
  id: `${cliente}-${inicio}`, cliente_id: cliente, inicio, estado, servicio_id: 's1', profesional_id: 'p1', ...extra,
});
const fila = (extra: Partial<FilaCartera>): FilaCartera => ({
  ...agregarCartera([base('x')], [], [], [], HOY)[0], ...extra,
});

Deno.test('una fecha sin hora no se mueve de dia', () => {
  assertEquals(diaLocal('2026-03-01').getDate(), 1);
  assertEquals(claveDia('2026-03-01'), '2026-03-01');
});

Deno.test('los dias se cuentan enteros y sobreviven al cambio de hora', () => {
  assertEquals(diasEntre('2026-11-01', HOY), 5);
  assertEquals(diasEntre('2026-03-28', '2026-03-30'), 2);
  assertEquals(diasEntre(HOY, '2026-11-01'), -5);
});

Deno.test('cumpleanos: hoy, proximamente y dando la vuelta al ano', () => {
  assertEquals(diasHastaCumple('1900-11-06', HOY), 0);
  assertEquals(diasHastaCumple('1900-11-09', HOY), 3);
  assertEquals(diasHastaCumple('1900-11-05', HOY), 364);
  assertEquals(diasHastaCumple(null, HOY), null);
  assertEquals(diasHastaCumple('basura', HOY), null);
});

Deno.test('el 29 de febrero tiene cumpleanos en un ano que no es bisiesto', () => {
  assertEquals(diasHastaCumple('1900-02-29', new Date(2027, 1, 27)), 2);
});

Deno.test('cuanto hace, dicho como lo diria alguien', () => {
  assertEquals(haceTexto(null), 'Nunca');
  assertEquals(haceTexto(0), 'Hoy');
  assertEquals(haceTexto(1), 'Ayer');
  assertEquals(haceTexto(9), 'Hace 9 días');
  assertEquals(haceTexto(21), 'Hace 3 semanas');
  assertEquals(haceTexto(120), 'Hace 4 meses');
  assertEquals(haceTexto(400), 'Hace un año');
  assertEquals(haceTexto(800), 'Hace 2 años');
});

Deno.test('euros: millares con punto y centimos solo si los hay', () => {
  assertEquals(euros(124000), '1.240 €');
  assertEquals(euros(6250), '62,50 €');
  assertEquals(euros(5), '0,05 €');
  assertEquals(euros(null), '0 €');
  assertEquals(euros(-1500), '-15 €');
  assertEquals(euros(123456700), '1.234.567 €');
});

Deno.test('la ficha generica de "sin cita" no tiene ritmo', () => {
  assertEquals(ritmoFiable(1), null);
  assertEquals(ritmoFiable(0), null);
  assertEquals(ritmoFiable(null), null);
  assertEquals(ritmoFiable(2), 2);
});

Deno.test('el momento sale del ritmo de cada clienta', () => {
  const c = { proxima_inicio: null, frecuencia_dias: 30, visitas: 8 };
  assertEquals(momentoDe(c, 10), 'al_dia');
  assertEquals(momentoDe(c, 30), 'le_toca');
  assertEquals(momentoDe(c, 42), 'le_toca');
  assertEquals(momentoDe(c, 43), 'se_va');
  assertEquals(momentoDe(c, 90), 'se_va');
  assertEquals(momentoDe(c, 91), 'dormida');
});

Deno.test('con cita pendiente no se le reclama nada', () => {
  assertEquals(momentoDe({ proxima_inicio: '2026-11-12T10:00:00Z', frecuencia_dias: 30, visitas: 8 }, 200), 'con_cita');
});

Deno.test('sin ritmo manda la antiguedad', () => {
  assertEquals(momentoDe({ proxima_inicio: null, frecuencia_dias: null, visitas: 1 }, 20), 'al_dia');
  assertEquals(momentoDe({ proxima_inicio: null, frecuencia_dias: 1, visitas: 200 }, 91), 'dormida');
  assertEquals(momentoDe({ proxima_inicio: null, frecuencia_dias: null, visitas: 0 }, null), 'sin_visitas');
});

Deno.test('tipo por visitas o gasto', () => {
  assertEquals(tipoDe(11, 0), 'mejor');
  assertEquals(tipoDe(1, 50001), 'mejor');
  assertEquals(tipoDe(3, 0), 'habitual');
  assertEquals(tipoDe(2, 0), 'nueva');
});

Deno.test('el riesgo es el mismo calculo que la BD', () => {
  assertEquals(riesgoDe(0, 0, 10), 'bajo');
  assertEquals(riesgoDe(0, 0, 1), 'bajo');
  assertEquals(riesgoDe(1, 0, 10), 'medio');
  assertEquals(riesgoDe(0, 2, 10), 'medio');
  assertEquals(riesgoDe(2, 0, 10), 'alto');
  assertEquals(riesgoDe(1, 1, 1), 'alto');
});

Deno.test('si falla se dice en una frase', () => {
  assertEquals(fiabilidadTexto(0, 0), 'Nunca ha fallado');
  assertEquals(fiabilidadTexto(1, 0), 'Faltó una vez sin avisar');
  assertEquals(fiabilidadTexto(2, 1), 'Faltó 2 veces sin avisar y canceló una vez a última hora');
  assertEquals(fiabilidadTexto(0, 3), 'Canceló 3 veces a última hora');
});

Deno.test('el ritmo se explica en una frase', () => {
  const c = (dias: number | null, f: number | null) => {
    const momento = momentoDe({ proxima_inicio: null, frecuencia_dias: f, visitas: 5 }, dias);
    return ritmoTexto({ momento, dias, frecuencia_dias: f });
  };
  assertEquals(c(38, 35), 'Le toca ya: lleva 38 días y suele venir cada 35');
  assertEquals(c(80, 40), 'Se está yendo: lleva 80 días y suele venir cada 40');
  assertEquals(c(200, 40), 'Hace 7 meses que no viene');
  assertEquals(c(30, 35), 'Le toca en 5 días');
  assertEquals(c(34, 35), 'Le toca mañana');
  assertEquals(c(null, null), 'Todavía no ha venido');
  assertEquals(c(10, null), '');
});

Deno.test('visitas: solo lo completado y un dia cuenta una vez', () => {
  const [c] = agregarCartera([base('a')], [
    cita('a', '2026-10-01T09:00:00Z', 'completada'),
    cita('a', '2026-10-01T11:00:00Z', 'completada'),
    cita('a', '2026-10-20T09:00:00Z', 'cancelada'),
    cita('a', '2026-10-21T09:00:00Z', 'no_presentada'),
    cita('a', '2026-11-20T09:00:00Z', 'confirmada'),
  ], [], [], HOY);
  assertEquals(c.visitas, 1);
  assertEquals(c.ultima_visita, '2026-10-01');
  assertEquals(c.no_shows, 1);
  assertEquals(c.proxima_inicio, '2026-11-20T09:00:00Z');
});

Deno.test('una cita futura nunca es la ultima visita', () => {
  const [c] = agregarCartera([base('a')], [cita('a', '2026-12-01T09:00:00Z', 'confirmada')], [], [], HOY);
  assertEquals(c.ultima_visita, null);
  assertEquals(c.visitas, 0);
});

Deno.test('la historia importada no se pierde: manda lo que sea mayor', () => {
  const [importada] = agregarCartera(
    [base('a', { total_visitas: 12, ultima_visita: '2026-05-10', primera_visita: '2020-01-01' })],
    [cita('a', '2026-03-01T09:00:00Z', 'completada')], [], [], HOY,
  );
  assertEquals(importada.visitas, 12);
  assertEquals(importada.ultima_visita, '2026-05-10');
  assertEquals(importada.primera_visita, '2020-01-01');
  const [reciente] = agregarCartera(
    [base('a', { total_visitas: 1, ultima_visita: '2026-05-10' })],
    [cita('a', '2026-10-01T09:00:00Z', 'completada'), cita('a', '2026-10-15T09:00:00Z', 'completada')], [], [], HOY,
  );
  assertEquals(reciente.visitas, 2);
  assertEquals(reciente.ultima_visita, '2026-10-15');
});

Deno.test('lo gastado es lo cobrado, sin propinas ni anulados', () => {
  const [c] = agregarCartera([base('a')], [], [
    { cliente_id: 'a', total_cents: 5500, propina_cents: 500, estado: 'completado' },
    { cliente_id: 'a', total_cents: 3000, propina_cents: 0, estado: 'completado' },
    { cliente_id: 'a', total_cents: 9000, propina_cents: 0, estado: 'anulado' },
    { cliente_id: 'a', total_cents: 9000, propina_cents: 0, estado: 'reembolsado' },
  ], [], HOY);
  assertEquals(c.gasto_cents, 8000);
  assertEquals(c.tickets, 2);
  assertEquals(c.ticket_medio_cents, 4000);
});

Deno.test('sin cobros se usa el ticket importado', () => {
  const [c] = agregarCartera([base('a', { ticket_medio: 45.5 })], [], [], [], HOY);
  assertEquals(c.ticket_medio_cents, 4550);
  assertEquals(c.gasto_cents, 0);
});

Deno.test('cancelar a menos de 24 h cuenta como cancelacion tardia', () => {
  const [c] = agregarCartera([base('a')], [
    cita('a', '2026-10-10T10:00:00Z', 'cancelada', { modificado_at: '2026-10-10T08:00:00Z' }),
    cita('a', '2026-10-20T10:00:00Z', 'cancelada', { modificado_at: '2026-10-01T08:00:00Z' }),
  ], [], [], HOY);
  assertEquals(c.cancelaciones_tardias, 1);
});

Deno.test('servicio y profesional habituales son los que mas se repiten', () => {
  const [c] = agregarCartera([base('a')], [
    cita('a', '2026-09-01T09:00:00Z', 'completada', { servicio_id: 'corte', profesional_id: 'carla' }),
    cita('a', '2026-09-20T09:00:00Z', 'completada', { servicio_id: 'corte', profesional_id: 'carla' }),
    cita('a', '2026-10-20T09:00:00Z', 'completada', { servicio_id: 'color', profesional_id: 'ana' }),
  ], [], [], HOY);
  assertEquals(c.servicio_habitual_id, 'corte');
  assertEquals(c.profesional_habitual_id, 'carla');
  assertEquals(c.ultimo_servicio_id, 'color');
  assertEquals(c.ultimo_profesional_id, 'ana');
});

Deno.test('en un empate de habitual gana el id menor, como en la BD', () => {
  const [c] = agregarCartera([base('a')], [
    cita('a', '2026-09-01T09:00:00Z', 'completada', { servicio_id: 'zeta', profesional_id: 'zeta' }),
    cita('a', '2026-09-20T09:00:00Z', 'completada', { servicio_id: 'alfa', profesional_id: 'alfa' }),
  ], [], [], HOY);
  assertEquals(c.servicio_habitual_id, 'alfa');
  assertEquals(c.profesional_habitual_id, 'alfa');
});

Deno.test('solo cuentan los bonos activos', () => {
  const [c] = agregarCartera([base('a')], [], [], [
    { cliente_id: 'a', sesiones_disponibles: 3, estado: 'activo' },
    { cliente_id: 'a', sesiones_disponibles: 2, estado: 'caducado' },
  ], HOY);
  assertEquals(c.bono_sesiones, 3);
});

Deno.test('los enlaces antiguos siguen llevando a su filtro', () => {
  assertEquals(filtroDesdeUrl('fuga'), 'se_van');
  assertEquals(filtroDesdeUrl('recompra'), 'les_toca');
  assertEquals(filtroDesdeUrl('alergias'), 'alergias');
  assertEquals(filtroDesdeUrl('otra'), null);
  assertEquals(filtroDesdeUrl(undefined), null);
});

Deno.test('los filtros cuentan lo mismo que filtran', () => {
  const lista = [
    enriquecer(fila({ id: 'a', nombre: 'Ana', ultima_visita: '2026-10-01', frecuencia_dias: 30, visitas: 8, alergias: 'PPD' }), HOY),
    enriquecer(fila({ id: 'b', nombre: 'Berta', ultima_visita: '2026-08-20', frecuencia_dias: 30, visitas: 8 }), HOY),
    enriquecer(fila({ id: 'c', nombre: 'Clara', ultima_visita: '2026-11-01', visitas: 1, no_shows: 2 }), HOY),
  ];
  const n = contarFiltros(lista);
  assertEquals(n.todas, 3);
  assertEquals(n.les_toca, 1);
  assertEquals(n.se_van, 1);
  assertEquals(n.fallan, 1);
  assertEquals(n.alergias, 1);
  assertEquals(n.sin_telefono, 3);
  assertEquals(lista.filter((c) => pasaFiltro(c, 'les_toca')).map((c) => c.id), ['a']);
});

Deno.test('"fallan" no incluye a quien solo tiene poco historial', () => {
  const nueva = enriquecer(fila({ id: 'n', visitas: 1 }), HOY);
  assertEquals(pasaFiltro(nueva, 'fallan'), false);
});

Deno.test('ordena sin importar tildes y deja a quien nunca vino al final', () => {
  const lista = [
    enriquecer(fila({ id: 'b', nombre: 'Ángela', ultima_visita: '2026-10-01', gasto_cents: 100, visitas: 2 }), HOY),
    enriquecer(fila({ id: 'a', nombre: 'Berta', ultima_visita: '2026-11-01', gasto_cents: 900, visitas: 9 }), HOY),
    enriquecer(fila({ id: 'c', nombre: 'Celia', ultima_visita: null }), HOY),
  ];
  assertEquals(ordenar(lista, 'nombre').map((c) => c.id), ['b', 'a', 'c']);
  assertEquals(ordenar(lista, 'reciente').map((c) => c.id), ['a', 'b', 'c']);
  assertEquals(ordenar(lista, 'gasto').map((c) => c.id), ['a', 'b', 'c']);
  assertEquals(ordenar(lista, 'visitas').map((c) => c.id), ['a', 'b', 'c']);
});
