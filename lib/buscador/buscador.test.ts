// Ejecutar: deno test --allow-read --allow-env --sloppy-imports --no-check lib/buscador
import { assert, assertEquals } from 'jsr:@std/assert@1';
import { aUnaLetra, normalizar } from './texto.ts';
import { casaTelefono, consultaTelefono, indexarTelefono, pareceTelefono } from './telefono.ts';
import { clasificarEntrada, leerDirecta } from './clasificar.ts';
import { CATALOGO, catalogoPermitido } from './catalogo.ts';
import { buscar, citaPorCobrar, crearIndice, fechaCorta, siguienteCita, type CitaBusqueda, type ClienteBusqueda } from './indice.ts';

const permisos = (role: string, plan = 'estudio') => ({ profile: { role, plan }, demo: false, puedeEscribirAgenda: role !== 'employee' });

Deno.test('normalizar quita acentos, mayusculas y espacios de mas', () => {
  assertEquals(normalizar('  María  JOSÉ '), 'maria jose');
});

Deno.test('a una letra: sobra, falta, cambia o cruzadas; dos errores no', () => {
  assert(aUnaLetra('marta', 'mrata'));
  assert(aUnaLetra('marta', 'mart'));
  assert(aUnaLetra('marta', 'marga') === true);
  assert(!aUnaLetra('marta', 'mario'));
});

Deno.test('telefono: con espacios, prefijo o guiones es el mismo numero', () => {
  const casa = (guardado: string | null, consulta: string) => casaTelefono(indexarTelefono(guardado), consultaTelefono(consulta));
  assertEquals(indexarTelefono('+34 612 34 56 78').nacional, '612345678');
  assertEquals(indexarTelefono('0034-612-345-678').nacional, '612345678');
  assertEquals(indexarTelefono('612345678').nacional, '612345678');
  assertEquals(indexarTelefono('+44 7700 900123').nacional, '447700900123');
  assert(casa('612 34 56 78', '612345678'));
  assert(casa('612345678', '612 345'));
  assert(casa('+34612345678', '612 34'));
  assert(casa('612345678', '+34 612'));
  assert(casa('612345678', '0034 612'));
  assert(casa('612345678', '5678'));
  assert(casa('+34612345678', '346'));
  assert(!casa('612345678', '99'));
  assert(!casa(null, '612'));
});

Deno.test('parece telefono solo si son digitos', () => {
  assert(pareceTelefono('612 34'));
  assert(pareceTelefono('+34 612'));
  assert(!pareceTelefono('12'));
  assert(!pareceTelefono('marta 612'));
});

Deno.test('clasificar: busqueda, telefono, accion y frase', () => {
  const t = (s: string) => clasificarEntrada(s).tipo;
  assertEquals(t(''), 'vacio');
  assertEquals(t('Marta'), 'busqueda');
  assertEquals(t('Marta Ruiz'), 'busqueda');
  assertEquals(t('612 345'), 'telefono');
  assertEquals(t('nueva cita'), 'accion');
  assertEquals(t('Añadir clienta'), 'accion');
  assertEquals(t('ir a caja'), 'accion');
  assertEquals(t('Mueve a Marta a las 5'), 'frase');
  assertEquals(t('¿cuánto llevo esta semana?'), 'frase');
  assertEquals(t('cuanto llevo esta semana'), 'frase');
  assertEquals(t('Bloquea mañana de 10 a 12'), 'frase');
  assertEquals(t('marta mañana a las 5'), 'frase');
  assertEquals(t('maria del carmen lopez de la fuente'), 'frase');
  assertEquals(t('confirma'), 'busqueda');
  assertEquals(t('lista de espera'), 'busqueda');
  assertEquals(clasificarEntrada('maria del carmen lopez de la fuente').fuerte, false);
  assertEquals(clasificarEntrada('Mueve a Marta a las 5').fuerte, true);
});

Deno.test('catalogo: lo que el rol o el plan no permiten no aparece', () => {
  const ids = (role: string, plan?: string) => catalogoPermitido(permisos(role, plan)).map((e) => e.id);
  assert(ids('owner').includes('caja'));
  assert(!ids('employee').includes('caja'));
  assert(!ids('employee').includes('cobrar'));
  assert(!ids('employee').includes('bloquear'));
  assert(ids('employee').includes('mi-jornada'));
  assert(!ids('owner', 'esencial').includes('stock'));
  assert(!ids('owner', 'esencial').includes('presupuestos'));
  assert(catalogoPermitido({ profile: { role: 'owner', plan: 'esencial' }, demo: true, puedeEscribirAgenda: true }).some((e) => e.id === 'stock'));
  assert(!catalogoPermitido({ profile: null, demo: false, puedeEscribirAgenda: false }).some((e) => e.id === 'caja'));
});

const clientes: ClienteBusqueda[] = [
  { id: 'c1', nombre: 'Marta Ruiz', telefono: '612 34 56 78' },
  { id: 'c2', nombre: 'María José Núñez', telefono: '+34699111222' },
  { id: 'c3', nombre: 'Ana Cobo', telefono: null, email: 'ana@correo.es' },
  { id: 'c4', nombre: 'Carmen Gil', telefono: '600000000' },
];
const ahora = new Date('2026-11-06T10:00:00').getTime();
const citas: CitaBusqueda[] = [
  { id: 'a', inicio: '2026-11-06T09:00:00', fin: '2026-11-06T09:30:00', estado: 'completada', cliente_id: 'c1', servicio_id: 's1', profesional_id: 'p1' },
  { id: 'b', inicio: '2026-11-07T11:00:00', fin: '2026-11-07T11:30:00', estado: 'confirmada', cliente_id: 'c1', servicio_id: 's1', profesional_id: 'p1' },
  { id: 'c', inicio: '2026-11-06T12:00:00', fin: '2026-11-06T12:30:00', estado: 'pendiente', cliente_id: 'c4', servicio_id: 's1', profesional_id: 'p1' },
  { id: 'd', inicio: '2026-11-06T10:30:00', fin: '2026-11-06T11:00:00', estado: 'cancelada', cliente_id: 'c1', servicio_id: 's1', profesional_id: 'p1' },
];
const ix = crearIndice({
  clientes, citas, catalogo: catalogoPermitido(permisos('owner')),
  servicios: [{ id: 's1', nombre: 'Corte señora', precio: 18, activo: true }, { id: 's2', nombre: 'Viejo', activo: false }],
  profesionales: [{ id: 'p1', nombre: 'Laura' }],
});
const primero = (q: string) => buscar(ix, q, ahora)[0]?.filas[0];

Deno.test('buscar clientas por nombre sin acentos y por telefono con o sin espacios', () => {
  assertEquals(primero('mar')?.id, 'c1');
  assertEquals(primero('nunez')?.id, 'c2');
  assertEquals(primero('612345678')?.id, 'c1');
  assertEquals(primero('612 34')?.id, 'c1');
  assertEquals(primero('699 111')?.id, 'c2');
  assertEquals(primero('ana@cor')?.id, 'c3');
});

Deno.test('una letra mal sigue encontrando a la clienta', () => {
  assertEquals(primero('mrata')?.id, 'c1');
});

Deno.test('con tres letras gana la accion; con dos, la clienta', () => {
  assertEquals(primero('cob')?.id, 'cobrar');
  assertEquals(primero('ca')?.id, 'c4');
});

Deno.test('citas: fuera las canceladas, las proximas primero', () => {
  const g = buscar(ix, 'marta', ahora).find((x) => x.id === 'citas');
  assertEquals(g?.filas.map((f) => f.id), ['b', 'a']);
});

Deno.test('un servicio dado de baja no sale', () => {
  assertEquals(buscar(ix, 'viejo', ahora).length, 0);
  assertEquals(buscar(ix, 'corte', ahora).find((g) => g.id === 'servicios')?.filas[0].id, 's1');
});

Deno.test('siguiente cita: la primera por venir que siga en pie', () => {
  assertEquals(siguienteCita(citas, ahora)?.id, 'c');
  assertEquals(siguienteCita([], ahora), null);
});

Deno.test('fecha corta en palabras', () => {
  const hoy = new Date('2026-11-06T10:00:00');
  assertEquals(fechaCorta('2026-11-06T17:00:00', hoy), 'Hoy 17:00');
  assertEquals(fechaCorta('2026-11-07T09:30:00', hoy), 'Mañana 09:30');
});

Deno.test('veinte mil clientas se buscan muy por debajo de 100 ms', () => {
  const muchas: ClienteBusqueda[] = Array.from({ length: 20000 }, (_, i) => ({
    id: `x${i}`, nombre: `Clienta ${i} Fernández García`, telefono: `6${String(i).padStart(8, '0')}`,
  }));
  const grande = crearIndice({ clientes: muchas, citas: [], servicios: [], profesionales: [], catalogo: CATALOGO });
  // El mejor de tres: lo que se mide es el codigo, no a quien mas este usando la maquina.
  for (const q of ['fe', 'fer', 'garc', '600', 'zzzz']) {
    let ms = Infinity;
    for (let i = 0; i < 3; i += 1) {
      const t0 = performance.now();
      buscar(grande, q);
      ms = Math.min(ms, performance.now() - t0);
    }
    assert(ms < 100, `"${q}" ha tardado ${ms.toFixed(1)} ms`);
  }
});

Deno.test('el boton dice lo que pasa', async () => {
  const { etiquetaConfirmar, lineasDeAccion, sinMarca } = await import('./etiquetas.ts');
  assertEquals(etiquetaConfirmar({ tipo: 'confirmar_citas', citas: [{ id: '1', label: 'a' }, { id: '2', label: 'b' }], resumen: 'x' }), 'Confirmar 2 citas');
  assertEquals(etiquetaConfirmar({ tipo: 'reenviar_confirmacion', citas: [{ id: '1', label: 'a' }] }), 'Reenviar el aviso a 1 clienta');
  assertEquals(etiquetaConfirmar({ tipo: 'bloquear_hueco', resumen: 'Bloquear a Laura mañana de 10:00 a 12:00' }), 'Bloquear a Laura mañana de 10:00 a 12:00');
  assertEquals(etiquetaConfirmar({ tipo: 'raro', resumen: 'x'.repeat(90) }), 'Aplicar este cambio');
  assertEquals(lineasDeAccion({ tipo: 'confirmar_citas', citas: [{ id: '1', label: 'Elena 10:00' }] }), ['Elena 10:00']);
  assertEquals(sinMarca('Chispa no ha encontrado nada'), 'Mecha no ha encontrado nada');
  assertEquals(sinMarca('Resumir temas (IA)'), 'Resumir temas');
  assertEquals(sinMarca('Analizar con IA'), 'Analizar');
  assertEquals(sinMarca('Confirmar 3 citas del 2026-11-07'), 'Confirmar 3 citas del 7 de noviembre');
});

Deno.test('ordenes directas: el verbo dice que hacer y el resto se busca', () => {
  assertEquals(leerDirecta('ir a caja'), { verbo: 'ir', resto: 'caja' });
  assertEquals(leerDirecta('llévame a la lista de espera'), { verbo: 'ir', resto: 'lista de espera' });
  assertEquals(leerDirecta('abre ajustes'), { verbo: 'ir', resto: 'ajustes' });
  assertEquals(leerDirecta('cobrar a Marta'), { verbo: 'cobrar', resto: 'marta' });
  assertEquals(leerDirecta('cóbrale a Marta Ruiz'), { verbo: 'cobrar', resto: 'marta ruiz' });
  assertEquals(leerDirecta('nueva cita para Marta'), { verbo: 'nueva-cita', resto: 'marta' });
  assertEquals(leerDirecta('nueva cita'), null);
  assertEquals(leerDirecta('cobrar'), null);
  assertEquals(leerDirecta('Marta'), null);
  assertEquals(clasificarEntrada('cóbrale a Marta').tipo, 'accion');
});

Deno.test('que cobrar a una clienta: lo ultimo sin cobrar que ya empezo', () => {
  const lista: CitaBusqueda[] = [
    { id: 'pasada', inicio: '2026-11-05T10:00:00', fin: '2026-11-05T10:30:00', estado: 'completada', cliente_id: 'c1', servicio_id: 's', profesional_id: 'p', cobrada: false },
    { id: 'hoy', inicio: '2026-11-06T09:00:00', fin: '2026-11-06T09:30:00', estado: 'confirmada', cliente_id: 'c1', servicio_id: 's', profesional_id: 'p', cobrada: false },
    { id: 'cobrada', inicio: '2026-11-06T09:30:00', fin: '2026-11-06T09:45:00', estado: 'completada', cliente_id: 'c1', servicio_id: 's', profesional_id: 'p', cobrada: true },
    { id: 'futura', inicio: '2026-11-07T09:00:00', fin: '2026-11-07T09:30:00', estado: 'confirmada', cliente_id: 'c1', servicio_id: 's', profesional_id: 'p', cobrada: false },
  ];
  assertEquals(citaPorCobrar(lista, ahora)?.id, 'hoy');
  assertEquals(citaPorCobrar([], ahora), null);
});
