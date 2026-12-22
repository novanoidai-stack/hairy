// Ejecutar: deno test --allow-read --allow-env --sloppy-imports --no-check lib/ajustes/buscar.test.ts
import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { buscarAjustes, normalizar, palabrasDe, raiz } from './buscar';
import { AJUSTES, GRUPOS, SECCIONES, destinoDe, seccionesDe } from './registro';
import { apuntarClub } from '../club/encendido';

// Lo que escribe un salon de verdad, y donde tiene que llevarle.
const CASOS: [string, string][] = [
  ['quiero cobrar señal', 'politicas'],
  ['modo oscuro', 'cuenta'],
  ['poner la pantalla negra', 'cuenta'],
  ['cobrar señal', 'politicas'],
  ['pedir depósito a las que fallan', 'politicas'],
  ['fianza', 'politicas'],
  ['retener la tarjeta', 'politicas'],
  ['conectar stripe', 'pagos'],
  ['bizum', 'pagos'],
  ['propinas', 'pagos'],
  ['quiero cambiar el logo', 'general'],
  ['el color de mi marca', 'general'],
  ['canarias', 'general'],
  ['vacaciones de agosto', 'horarios'],
  ['cierro al mediodía', 'horarios'],
  ['lavacabezas', 'recursos'],
  ['nuevo servicio', 'servicios'],
  ['precio distinto para un senior', 'servicios'],
  ['que no reserven para hoy', 'reserva'],
  ['hasta cuándo pueden reservar', 'reserva'],
  ['código qr', 'reserva'],
  ['abrir la tienda', 'tienda'],
  ['cuántos días se guarda lo apartado', 'tienda'],
  ['vender cartas en mi web', 'tienda'],
  ['ocultar precios', 'reserva'],
  ['cerrar las reservas', 'reserva'],
  ['recordatorio 48 horas antes', 'notificaciones'],
  ['no mandar mensajes de noche', 'notificaciones'],
  ['felicitar cumpleaños', 'notificaciones'],
  ['lista de espera', 'lista_espera'],
  ['reseñas de google', 'resenas'],
  ['puntos de fidelización', 'recompensas'],
  ['invitar a una empleada', 'accesos'],
  ['quién ve la caja', 'accesos'],
  ['comisión de cada empleada', 'comisiones'],
  ['fichar', 'jornada'],
  ['contraseña', 'cuenta'],
  ['letra más grande', 'cuenta'],
  ['darme de baja', 'privacidad'],
  ['descargar mis datos', 'privacidad'],
  ['nif', 'fiscal'],
  ['iva', 'fiscal'],
  ['vengo de booksy', 'migracion_magica'],
  ['apagar el asistente', 'asistente'],
  ['cambiar de plan', 'plan'],
  ['hablar con alguien', 'soporte'],
];

for (const [consulta, seccion] of CASOS) {
  Deno.test(`«${consulta}» lleva a ${seccion}`, () => {
    const primeros = buscarAjustes(consulta).slice(0, 3).map((r) => r.seccion);
    assert(primeros.includes(seccion), `salio: ${primeros.join(', ') || '(nada)'}`);
  });
}

Deno.test('las erratas se perdonan en palabras largas', () => {
  assertEquals(buscarAjustes('recordatrio')[0]?.id, 'notifRecordatorioActiva');
  assert(buscarAjustes('fidelizacin').some((r) => r.seccion === 'recompensas'));
});

Deno.test('tildes, eñes y mayusculas no cuentan', () => {
  assertEquals(normalizar('SEÑAL Cómo'), 'senal como');
  assertEquals(buscarAjustes('SEÑAL')[0]?.seccion, buscarAjustes('senal')[0]?.seccion);
});

Deno.test('las formas de una palabra caen en la misma raiz', () => {
  assertEquals(raiz('cobrar'), raiz('cobros'));
  assertEquals(raiz('reservar'), raiz('reservas'));
  assertEquals(raiz('senal'), raiz('senales'));
});

Deno.test('las palabras vacias no cuentan, salvo que no quede otra cosa', () => {
  assertEquals(palabrasDe('quiero poner la señal'), ['senal']);
  assertEquals(palabrasDe('activar'), [raiz('activar')]);
});

Deno.test('sin nada util no hay resultados ni errores', () => {
  assertEquals(buscarAjustes(''), []);
  assertEquals(buscarAjustes('   '), []);
  assertEquals(buscarAjustes('zzzzqqq'), []);
});

const EXTRAS = [
  { id: 'servicio:1', seccion: 'servicios', titulo: 'Mechas Balayage + Matiz', ayuda: '120 min · 85 €', sinonimos: ['precio', 'duracion', 'servicio'] },
  { id: 'persona:1', seccion: 'comisiones', titulo: 'Laura Fernández', ayuda: 'Comisión 28 %', sinonimos: ['comision', 'porcentaje'] },
];

Deno.test('encuentra lo del propio salon, no solo ajustes', () => {
  assertEquals(buscarAjustes('balayage', 8, EXTRAS)[0]?.id, 'servicio:1');
  assertEquals(buscarAjustes('precio del balayage', 8, EXTRAS)[0]?.id, 'servicio:1');
  assertEquals(buscarAjustes('comisión de laura', 8, EXTRAS)[0]?.id, 'persona:1');
  assertEquals(buscarAjustes('balayage')[0]?.id === 'servicio:1', false);
});

Deno.test('un dato no tapa a un ajuste que casa mejor', () => {
  assertEquals(buscarAjustes('propinas', 8, EXTRAS)[0]?.tipo === 'dato', false);
  assertEquals(buscarAjustes('horario', 8, EXTRAS)[0]?.tipo === 'dato', false);
});

Deno.test('respeta el limite', () => {
  assert(buscarAjustes('cita', 3).length <= 3);
});

Deno.test('un ajuste pendiente se encuentra y lo dice', () => {
  const r = buscarAjustes('formula de color').find((x) => x.id === 'plantillasFormula');
  assertEquals(r?.pendiente, true);
});

Deno.test('los id de ?tab= que usan otras pantallas siguen llevando a su seccion', () => {
  const heredados = ['general', 'horarios', 'servicios', 'agenda', 'recursos', 'comisiones', 'pagos', 'presupuestos', 'plantillas',
    'migracion_magica', 'notificaciones', 'politicas', 'reserva', 'recompensas', 'referidos', 'accesos', 'cuenta', 'soporte'];
  for (const tab of heredados) assertEquals(destinoDe(tab).tipo, 'seccion', tab);
});

Deno.test('con club de fichas no se ofrece la fidelizacion antigua, y su enlace sigue abriendo', () => {
  const hay = () => seccionesDe('mensajes').some((s) => s.id === 'recompensas');
  const sale = () => buscarAjustes('puntos de fidelización').some((r) => r.seccion === 'recompensas');
  assert(hay() && sale());
  apuntarClub(true);
  try {
    assert(!hay() && !sale());
    assertEquals(destinoDe('recompensas').tipo, 'seccion');
  } finally {
    apuntarClub(false);
  }
});

Deno.test('un grupo se abre por su id y lo desconocido cae en la portada', () => {
  assertEquals(destinoDe('salon').tipo, 'grupo');
  assertEquals(destinoDe('no_existe').tipo, 'portada');
  assertEquals(destinoDe(null).tipo, 'portada');
  assertEquals(destinoDe('voz').tipo, 'portada');
});

Deno.test('el registro no tiene cabos sueltos', () => {
  const ids = new Set<string>();
  for (const a of AJUSTES) {
    assert(!ids.has(a.id), `id repetido: ${a.id}`);
    ids.add(a.id);
    assert(SECCIONES.some((s) => s.id === a.seccion), `seccion desconocida en ${a.id}: ${a.seccion}`);
    assert((a.ayuda ?? '').length <= 90, `ayuda de mas de una linea en ${a.id}`);
    assert(!/[¡!]/.test(`${a.etiqueta} ${a.ayuda ?? ''}`), `exclamacion en ${a.id}`);
  }
  for (const g of GRUPOS) assert(seccionesDe(g.id).length > 0, `grupo vacio: ${g.id}`);
  const secciones = new Set(SECCIONES.map((s) => s.id));
  assertEquals(secciones.size, SECCIONES.length);
  for (const g of GRUPOS) assert(!secciones.has(g.id), `un grupo no puede llamarse como una seccion: ${g.id}`);
});

Deno.test('confirmacionNotificar ya no es un ajuste: las reservas por confirmar siempre avisan', () => {
  assertEquals(AJUSTES.some((a) => a.id === 'confirmacionNotificar'), false);
});

Deno.test('solo quedan pendientes los que nadie lee todavia', () => {
  const pendientes = AJUSTES.filter((a) => a.pendiente).map((a) => a.id).sort();
  assertEquals(pendientes, ['plantillasFormula', 'precios_categoria', 'variantes']);
});

Deno.test('hay pocos grupos', () => {
  assertEquals(GRUPOS.length, 6);
});
