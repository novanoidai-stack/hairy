// Ejecutar: deno test --allow-read --allow-env --sloppy-imports --no-check lib/buscador
import { assert, assertEquals } from 'jsr:@std/assert@1';
import { ajustesPermitidos, catalogoPermitido } from './catalogo.ts';
import { construirSecciones, type ContextoFilas, type Fila, type Seccion } from './filas.ts';
import { crearIndice, type CitaBusqueda } from './indice.ts';

const ahora = new Date(2026, 10, 6, 10, 0).getTime();
const permisos = { profile: { role: 'owner', plan: 'estudio' }, demo: false, puedeEscribirAgenda: true };
const citas: CitaBusqueda[] = [
  { id: 'a', inicio: new Date(2026, 10, 6, 9, 0).toISOString(), fin: new Date(2026, 10, 6, 9, 30).toISOString(), estado: 'completada', cliente_id: 'c1', servicio_id: 's1', profesional_id: 'p1', cobrada: false },
  { id: 'b', inicio: new Date(2026, 10, 6, 12, 0).toISOString(), fin: new Date(2026, 10, 6, 12, 30).toISOString(), estado: 'pendiente', cliente_id: 'c2', servicio_id: 's1', profesional_id: 'p1' },
  { id: 'c', inicio: new Date(2026, 10, 7, 12, 0).toISOString(), fin: new Date(2026, 10, 7, 12, 30).toISOString(), estado: 'confirmada', cliente_id: 'c3', servicio_id: 's1', profesional_id: 'p2' },
];

function contexto(cambios: Partial<ContextoFilas> = {}): ContextoFilas {
  const catalogo = cambios.catalogo ?? catalogoPermitido(permisos);
  return {
    indice: crearIndice({
      clientes: [
        { id: 'c1', nombre: 'Marta Ruiz', telefono: '+34612345678' },
        { id: 'c2', nombre: 'Marta Gil', telefono: '600 111 222' },
        { id: 'c3', nombre: 'María del Carmen López de la Fuente', telefono: null },
        { id: 'c0', nombre: 'Marta Alba', telefono: null },
      ],
      citas,
      catalogo,
      servicios: [{ id: 's1', nombre: 'Corte señora', precio: 18, duracion_activa_min: 30, activo: true }],
      profesionales: [{ id: 'p1', nombre: 'Laura' }, { id: 'p2', nombre: 'Carlos' }],
    }),
    catalogo,
    ahora,
    conversando: false,
    conversacion: null,
    asistenteActivo: true,
    ordenLocal: false,
    puedeAjustes: true,
    recientes: [],
    cobros: null,
    senales: [],
    preguntas: [{ id: 'q', titulo: 'Revisar caja de hoy', frase: 'Hazme un resumen de la caja' }],
    ajustes: (q, hay) => ajustesPermitidos(q, permisos, hay),
    ...cambios,
  };
}

const filas = (s: Seccion[]): Fila[] => s.flatMap((x) => x.filas);
const claves = (s: Seccion[]) => filas(s).map((f) => f.clave);
const ids = (s: Seccion[]) => s.map((x) => x.id);

Deno.test('sin escribir: siguiente cita, cobros, recientes y acciones', () => {
  const s = construirSecciones('', contexto({ recientes: ['c3', 'borrada'], cobros: { total: 2, nombres: ['Marta · Corte'] } }));
  assertEquals(ids(s), ['ahora', 'recientes', 'hacer', 'preguntas']);
  assertEquals(s[0].filas[0].clave, 'ahora-siguiente');
  assert(s[0].filas[0].detalle?.startsWith('Siguiente cita'));
  assertEquals(s[0].filas[1].titulo, '2 cobros pendientes');
  assertEquals(s[1].filas.map((f) => f.clave), ['reciente-c3']);
  assertEquals(s[2].filas.map((f) => f.titulo), ['Nueva cita', 'Bloquear', 'Cobrar', 'Añadir clienta']);
});

Deno.test('sin escribir y con conversacion viva: se puede volver a ella', () => {
  const s = construirSecciones('', contexto({ conversacion: '¿cuánto llevo?' }));
  assertEquals(s[0].filas[0].titulo, 'Volver a la conversación');
  assertEquals(s[0].filas[0].intencion, { tipo: 'seguir-conversacion' });
});

Deno.test('conversando y sin escribir: la lista se aparta', () => {
  assertEquals(construirSecciones('', contexto({ conversando: true })), []);
});

Deno.test('sin addon: ni preguntas ni pedir', () => {
  const c = contexto({ asistenteActivo: false });
  assert(!ids(construirSecciones('', c)).includes('preguntas'));
  assert(!claves(construirSecciones('marta ruiz', c)).includes('pedir'));
});

Deno.test('sin addon: a una pregunta se le ofrece activarlo a quien puede', () => {
  assertEquals(claves(construirSecciones('¿cuánto llevo esta semana?', contexto({ asistenteActivo: false }))), ['activar']);
  assertEquals(claves(construirSecciones('¿cuánto llevo esta semana?', contexto({ asistenteActivo: false, puedeAjustes: false }))), []);
});

Deno.test('sin addon: las ordenes locales siguen funcionando', () => {
  const s = construirSecciones('Bloquea mañana de 10 a 12', contexto({ asistenteActivo: false, ordenLocal: true }));
  assertEquals(filas(s)[0].clave, 'pedir');
  assertEquals(filas(s)[0].detalle, 'Lo preparo y tú confirmas');
});

Deno.test('un nombre abre la ficha; con el modificador, cita nueva', () => {
  const f = filas(construirSecciones('marta ruiz', contexto()))[0];
  assertEquals(f.intencion, { tipo: 'abrir-clienta', id: 'c1' });
  assertEquals(f.conModificador, { tipo: 'nueva-cita', clienteId: 'c1' });
});

Deno.test('entre dos Martas va primero la que viene hoy y despues la abierta hace poco', () => {
  const orden = (c: ContextoFilas) => claves(construirSecciones('marta', c)).filter((k) => k.startsWith('clienta-'));
  assertEquals(orden(contexto()), ['clienta-c1', 'clienta-c2', 'clienta-c0']);
  assertEquals(orden(contexto({ recientes: ['c2'] })), ['clienta-c2', 'clienta-c1', 'clienta-c0']);
  assertEquals(orden(contexto({ recientes: ['c0'] })), ['clienta-c1', 'clienta-c2', 'clienta-c0']);
});

Deno.test('una palabra con resultados no ofrece preguntar; sin resultados, si', () => {
  assert(!claves(construirSecciones('marta', contexto())).includes('pedir'));
  assertEquals(filas(construirSecciones('zzzzz', contexto())).map((f) => f.clave), ['alta', 'pedir']);
});

Deno.test('una frase clara va primero al asistente', () => {
  assertEquals(filas(construirSecciones('¿cuánto llevo esta semana?', contexto()))[0].clave, 'pedir');
  assertEquals(filas(construirSecciones('Mueve a Marta a las 5', contexto()))[0].clave, 'pedir');
});

Deno.test('un nombre muy largo que existe se abre antes que preguntar', () => {
  const s = construirSecciones('María del Carmen López de la Fuente', contexto());
  assertEquals(filas(s)[0].clave, 'clienta-c3');
  assert(claves(s).includes('pedir'));
});

Deno.test('conversando, Intro sigue hablando salvo con una accion', () => {
  const c = contexto({ conversando: true });
  assertEquals(filas(construirSecciones('y la semana pasada', c))[0].clave, 'pedir');
  assertEquals(filas(construirSecciones('marta', c))[0].clave, 'pedir');
  assertEquals(filas(construirSecciones('nueva cita', c))[0].clave, 'nueva-cita');
});

Deno.test('ir a, cobrar a y nueva cita para', () => {
  assertEquals(filas(construirSecciones('ir a caja', contexto()))[0].clave, 'caja');
  assertEquals(filas(construirSecciones('llévame a horarios', contexto()))[0].intencion, { tipo: 'ir', ruta: '/(tabs)/configuracion', params: { tab: 'horarios' } });
  const cobrar = filas(construirSecciones('cobrar a marta ruiz', contexto()))[0];
  assertEquals(cobrar.titulo, 'Cobrar a Marta Ruiz');
  assertEquals(cobrar.intencion.tipo, 'abrir-cita');
  const sinCobrar = filas(construirSecciones('cobrar a marta gil', contexto()))[0];
  assertEquals(sinCobrar.intencion, { tipo: 'ir', ruta: '/(tabs)/caja' });
  assertEquals(filas(construirSecciones('nueva cita para marta gil', contexto()))[0].intencion, { tipo: 'nueva-cita', clienteId: 'c2' });
});

Deno.test('cobrar a alguien no aparece sin permiso de caja', () => {
  const catalogo = catalogoPermitido({ profile: { role: 'employee', plan: 'estudio' }, demo: false, puedeEscribirAgenda: false });
  const s = construirSecciones('cobrar a marta ruiz', contexto({ catalogo }));
  assert(!filas(s).some((f) => f.titulo.startsWith('Cobrar')));
});

Deno.test('un dia salta a la agenda y acota las citas', () => {
  const s = construirSecciones('mañana', contexto());
  assertEquals(filas(s)[0].titulo, 'Ver mañana en la agenda');
  assertEquals(filas(s)[0].intencion, { tipo: 'ir', ruta: '/(tabs)', params: { fecha: '2026-11-07' } });
  assert(claves(s).includes('cita-c'));
  const conNombre = construirSecciones('carlos mañana', contexto());
  assertEquals(claves(conNombre).filter((c) => c.startsWith('cita-')), ['cita-c']);
});

Deno.test('una clienta que no existe se puede dar de alta con lo escrito', () => {
  const nombre = filas(construirSecciones('Lucía Prado', contexto({ asistenteActivo: false })))[0];
  assertEquals(nombre.titulo, 'Añadir a Lucía Prado');
  assertEquals(nombre.intencion, { tipo: 'hacer', hacer: 'anadir-clienta', nombre: 'Lucía Prado' });
  const telefono = filas(construirSecciones('699 111 000', contexto()))[0];
  assertEquals(telefono.intencion, { tipo: 'hacer', hacer: 'anadir-clienta', telefono: '699 111 000' });
});

Deno.test('los ajustes salen del mismo mapa que la pantalla y llevan a la fila', () => {
  const f = filas(construirSecciones('señal', contexto())).find((x) => x.clave.startsWith('ajuste-'));
  assert(f, 'tiene que encontrar la señal');
  const i = f.intencion as { tipo: 'ir'; params: Record<string, string> };
  assert(i.params.tab);
  assertEquals(ajustesPermitidos('señal', { ...permisos, profile: { role: 'employee', plan: 'estudio' } }, false), []);
  assertEquals(ajustesPermitidos('lista de espera', { ...permisos, profile: { role: 'owner', plan: 'esencial' } }, false).some((a) => a.titulo === 'Lista de espera'), false);
});

Deno.test('las preguntas ya escritas se buscan como lo demas', () => {
  const s = construirSecciones('revisar', contexto());
  assertEquals(filas(s).find((f) => f.clave === 'pregunta-q')?.intencion, { tipo: 'pedir', frase: 'Hazme un resumen de la caja' });
});
