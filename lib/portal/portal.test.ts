// Ejecutar: deno test --no-check --sloppy-imports lib/portal/portal.test.ts
import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { formatearTelefono, normalizarTelefonoE164 } from './telefono.ts';
import { claveDia, diferenciaDias, fmtDuracion, fmtFechaLarga, fmtHora, franjaDe, hoyEnSalon, inicial, limiteCancelacion, sumarDias } from './tiempo.ts';
import { agruparPorFranja, buscarHueco, horasCercanas, horasDeGrupo, horasUnicas, type Hueco } from './huecos.ts';
import { alternar, cabeOtro, duracionTotal, fmtCentimos, fmtPrecio, MAX_SERVICIOS, nombreVisita, pideSenal, precioTotal } from './cesta.ts';
import { coloresDeAcento, contraste } from './acento.ts';
import { contenidoIcs, enlaceGoogle, enlaceMapa } from './calendario.ts';
import { clasificarErrorReserva } from './erroresReserva.ts';
import { desenlaceReserva, estadoCita } from './desenlace.ts';
import { codigoPostalValido, direccionValida, leerCodigosPostales, llegaA, normalizarCodigoPostal, tarifaDe } from './domicilio.ts';

const hueco = (slot: string, prof = 'a', reposo = false): Hueco => ({
  profesional_id: prof, profesional_nombre: prof, slot, en_reposo: reposo, reposo_disponible_min: reposo ? 30 : null,
});

Deno.test('telefono: movil espanol en todas sus formas', () => {
  for (const t of ['612345678', '612 345 678', '+34612345678', '0034 612 345 678', '34612345678', '+34 612-345-678']) {
    const r = normalizarTelefonoE164(t);
    assertEquals(r, { e164: '+34612345678', esValido: true, esMovilEspana: true }, t);
  }
});

Deno.test('telefono: un fijo espanol se queda en Espana, no se convierte en la India', () => {
  assertEquals(normalizarTelefonoE164('912345678'), { e164: '+34912345678', esValido: true, esMovilEspana: false });
});

Deno.test('telefono: extranjero con prefijo', () => {
  assertEquals(normalizarTelefonoE164('+351 912 345 678').e164, '+351912345678');
  assertEquals(normalizarTelefonoE164('00447911123456').e164, '+447911123456');
  assert(normalizarTelefonoE164('+33612345678').esValido);
  assertEquals(normalizarTelefonoE164('+33612345678').esMovilEspana, false);
});

Deno.test('telefono: lo mal escrito no pasa', () => {
  for (const t of ['', '   ', 'hola', '6123', '12345678', '512345678', '6123456789', '+34612', '+346123456789', '+123']) {
    assertEquals(normalizarTelefonoE164(t).esValido, false, t);
  }
});

Deno.test('telefono: se agrupa al escribir y no toca los internacionales', () => {
  assertEquals(formatearTelefono('612345678'), '612 345 678');
  assertEquals(formatearTelefono('6123'), '612 3');
  assertEquals(formatearTelefono('612345678999'), '612 345 678');
  assertEquals(formatearTelefono('+351 9123'), '+351 9123');
  assertEquals(formatearTelefono('abc'), '');
});

Deno.test('tiempo: la hora es la del salon aunque el navegador este en otra zona', () => {
  assertEquals(fmtHora('2026-11-07T10:00:00.000Z', 'es-ES', 'Europe/Madrid'), '11:00');
  assertEquals(fmtHora('2026-11-07T10:00:00.000Z', 'es-ES', 'Atlantic/Canary'), '10:00');
  assertEquals(fmtHora('2026-07-07T10:00:00.000Z', 'es-ES', 'Europe/Madrid'), '12:00');
});

Deno.test('tiempo: el dia cambia a medianoche del salon, no a la de UTC', () => {
  assertEquals(claveDia('2026-11-07T23:30:00.000Z', 'Europe/Madrid'), '2026-11-08');
  assertEquals(claveDia('2026-11-07T23:30:00.000Z', 'Atlantic/Canary'), '2026-11-07');
  assertEquals(hoyEnSalon('Europe/Madrid', new Date('2026-11-07T23:30:00.000Z')), '2026-11-08');
});

Deno.test('tiempo: sumar dias cruza meses y cambios de hora', () => {
  assertEquals(sumarDias('2026-10-24', 2), '2026-10-26');
  assertEquals(sumarDias('2026-12-31', 1), '2027-01-01');
  assertEquals(diferenciaDias('2026-10-24', '2026-10-26'), 2);
  assertEquals(diferenciaDias('2026-03-28', '2026-03-30'), 2);
});

Deno.test('tiempo: franjas y duraciones', () => {
  assertEquals(franjaDe('2026-11-07T12:59:00.000Z'), 'manana');
  assertEquals(franjaDe('2026-11-07T13:00:00.000Z'), 'tarde');
  assertEquals(franjaDe('2026-11-07T19:00:00.000Z'), 'noche');
  assertEquals(fmtDuracion(45), '45\u00a0min');
  assertEquals(fmtDuracion(60), '1\u00a0h');
  assertEquals(fmtDuracion(90), '1\u00a0h\u00a030\u00a0min');
  assertEquals(fmtFechaLarga('2026-11-07T10:00:00.000Z', 'es-ES'), 'sábado 7 de noviembre');
});

Deno.test('tiempo: el limite de cancelacion resta las horas del servicio', () => {
  assertEquals(limiteCancelacion('2026-11-07T10:00:00.000Z', 24), '2026-11-06T10:00:00.000Z');
});

Deno.test('inicial: la de un nombre que empieza por un emoji es su primera letra', () => {
  assertEquals(['Ana', ' ángel ', '🔥 Dani', '✂️Leo', '👨🏽‍🦱 «Iker»', '3 cortes', '🔥', '  '].map(inicial), ['A', 'Á', 'D', 'L', 'I', '3', '🔥', '']);
});

Deno.test('huecos: a la misma hora gana quien esta libre, sea cual sea el orden', () => {
  const a = horasUnicas([hueco('2026-11-07T10:00:00Z', 'ana', true), hueco('2026-11-07T10:00:00Z', 'bea')]);
  const b = horasUnicas([hueco('2026-11-07T10:00:00Z', 'bea'), hueco('2026-11-07T10:00:00Z', 'ana', true)]);
  assertEquals(a.length, 1);
  assertEquals(a[0].profesional_id, 'bea');
  assertEquals(b[0].profesional_id, 'bea');
});

Deno.test('huecos: se agrupan por franja y salen en orden', () => {
  const g = agruparPorFranja(horasUnicas([hueco('2026-11-07T16:00:00Z'), hueco('2026-11-07T09:00:00Z')]));
  assertEquals(g.map((x) => x.franja), ['manana', 'tarde']);
});

Deno.test('huecos: una hora se conserva solo si sigue existiendo con la misma persona', () => {
  const elegido = hueco('2026-11-07T10:00:00Z', 'ana');
  assertEquals(buscarHueco([hueco('2026-11-07T10:00:00Z', 'ana')], elegido)?.slot, elegido.slot);
  assertEquals(buscarHueco([hueco('2026-11-07T10:00:00Z', 'bea')], elegido), null);
});

Deno.test('huecos: si una hora se esfuma se ofrecen las mas cercanas, en orden', () => {
  const lista = ['09:00', '10:00', '10:30', '11:30', '18:00'].map((h) => hueco(`2026-11-07T${h}:00Z`));
  const r = horasCercanas(lista, '2026-11-07T10:15:00Z');
  assertEquals(r.map((x) => x.slot.slice(11, 16)), ['09:00', '10:00', '10:30']);
});

Deno.test('grupo: a cada persona una profesional distinta', () => {
  const s = '2026-11-07T10:00:00Z';
  const r = horasDeGrupo([{ huecos: [hueco(s, 'ana'), hueco(s, 'bea')] }, { huecos: [hueco(s, 'ana')] }]);
  assertEquals(r, [{ slot: s, profesionales: ['bea', 'ana'] }]);
});

Deno.test('grupo: sin reparto posible esa hora no se ofrece', () => {
  const s = '2026-11-07T10:00:00Z';
  assertEquals(horasDeGrupo([{ huecos: [hueco(s, 'ana')] }, { huecos: [hueco(s, 'ana')] }]), []);
  assertEquals(horasDeGrupo([{ huecos: [hueco(s, 'ana')] }, { huecos: [] }]), []);
  assertEquals(horasDeGrupo([]), []);
});

Deno.test('cesta: suma, nombra y sabe si pide senal', () => {
  const c = [{ id: '1', nombre: 'Tinte', precio: 40, duracion: 90 }, { id: '2', nombre: 'Secado', precio: 12.5, duracion: 30, prepago: true }];
  assertEquals(duracionTotal(c), 120);
  assertEquals(precioTotal(c), 52.5);
  assertEquals(nombreVisita(c), 'Tinte + Secado');
  assert(pideSenal(c));
  assertEquals(pideSenal(c.slice(0, 1)), false);
});

Deno.test('cesta: nunca pasa del tope que acepta el servidor', () => {
  const s = (id: string) => ({ id, nombre: id, precio: 1, duracion: 1 });
  let c = ['1', '2', '3', '4'].map(s);
  assertEquals(c.length, MAX_SERVICIOS);
  assertEquals(cabeOtro(c), false);
  c = alternar(c, s('5'));
  assertEquals(c.length, 4);
  c = alternar(c, s('2'));
  assertEquals(c.map((x) => x.id), ['1', '3', '4']);
});

Deno.test('precios: sin decimales cuando no hacen falta', () => {
  assertEquals(fmtPrecio(52, 'es-ES').replace(/\s/g, ' '), '52 €');
  assertEquals(fmtPrecio(12.5, 'es-ES').replace(/\s/g, ' '), '12,50 €');
  assertEquals(fmtCentimos(1250, 'es-ES').replace(/\s/g, ' '), '12,50 €');
});

Deno.test('acento: sin color elegido el portal va en tinta', () => {
  for (const c of [null, undefined, '', '#f4501e', '#F4501E', 'rojo']) {
    assertEquals(coloresDeAcento(c).acento, '#1D1D1F', String(c));
  }
});

Deno.test('acento: cualquier color se lee, encima y como texto', () => {
  for (const c of ['#FFD400', '#7A1F3D', '#00FF88', '#FFFFFF', '#000000', '#0071E3', '#abc']) {
    const r = coloresDeAcento(c);
    assert(contraste(r.acento, r.sobreAcento) >= 4.5 || contraste(r.acento, r.sobreAcento) >= 3, `${c} encima`);
    assert(contraste(r.acentoTexto, '#FFFFFF') >= 4.5, `${c} texto`);
  }
});

Deno.test('acento: en oscuro, los 4.096 colores se leen sobre las tarjetas', () => {
  for (let i = 0; i < 4096; i++) {
    const c = `#${i.toString(16).padStart(3, '0')}`;
    const r = coloresDeAcento(c, true);
    assert(contraste(r.acento, '#1C1C1E') >= 3, `${c}: el boton no se distingue`);
    assert(contraste(r.acentoTexto, '#1C1C1E') >= 4.5, `${c}: el texto no se lee`);
    assert(contraste(r.acento, r.sobreAcento) >= 4, `${c}: lo de encima no se lee`);
  }
  // Un negro o un gris no tienen tono que aclarar: van en blanco, como el rotulo.
  assertEquals(coloresDeAcento('#111111', true).acento, '#F5F5F7');
});

Deno.test('acento: un color claro lleva tinta encima, uno oscuro blanco', () => {
  assertEquals(coloresDeAcento('#FFD400').sobreAcento, '#1D1D1F');
  assertEquals(coloresDeAcento('#7A1F3D').sobreAcento, '#FFFFFF');
});

Deno.test('calendario: el evento dura la visita entera y escapa lo que debe', () => {
  const e = { titulo: 'Corte, peinado', salon: 'Salón; Ana', inicioISO: '2026-11-07T10:00:00.000Z', minutos: 90, direccion: 'Calle Mayor 1, Madrid' };
  const ics = contenidoIcs(e, 'uid-1', new Date('2026-11-01T00:00:00.000Z'));
  assert(ics.includes('DTSTART:20261107T100000Z'));
  assert(ics.includes('DTEND:20261107T113000Z'));
  assert(ics.includes('SUMMARY:Corte\\, peinado · Salón\\; Ana'));
  assert(ics.includes('LOCATION:Calle Mayor 1\\, Madrid'));
  assert(ics.split('\r\n').length > 8);
  const g = new URL(enlaceGoogle(e));
  assertEquals(g.searchParams.get('dates'), '20261107T100000Z/20261107T113000Z');
  assertEquals(g.searchParams.get('location'), 'Calle Mayor 1, Madrid');
});

Deno.test('calendario: sin direccion no hay linea de lugar', () => {
  const ics = contenidoIcs({ titulo: 'Corte', salon: 'Ana', inicioISO: '2026-11-07T10:00:00.000Z', minutos: 30 }, 'x');
  assertEquals(ics.includes('LOCATION'), false);
  assert(enlaceMapa('Calle Mayor 1', 'Madrid').includes('Calle%20Mayor%201%2C%20Madrid'));
});

Deno.test('desenlace: pendiente no es confirmada', () => {
  assertEquals(desenlaceReserva({ estado: 'confirmada', deposito_requerido: false }), 'confirmada');
  assertEquals(desenlaceReserva({ estado: 'pendiente', deposito_requerido: true }), 'senal');
  assertEquals(desenlaceReserva({ estado: 'pendiente', deposito_requerido: false }), 'solicitud');
});

Deno.test('desenlace: el estado de una cita abierta desde su enlace', () => {
  const viva = { cancelable: true };
  assertEquals(estadoCita({ ...viva, estado: 'confirmada' }), 'confirmada');
  assertEquals(estadoCita({ ...viva, estado: 'pendiente', deposito_requerido: true, deposito_pagado: false }), 'senal');
  assertEquals(estadoCita({ ...viva, estado: 'pendiente', deposito_requerido: true, deposito_pagado: true }), 'solicitud');
  assertEquals(estadoCita({ ...viva, estado: 'pendiente' }), 'solicitud');
  assertEquals(estadoCita({ estado: 'cancelada', cancelable: false }), 'cancelada');
  assertEquals(estadoCita({ estado: 'completada', cancelable: false }), 'completada');
  assertEquals(estadoCita({ estado: 'no_presentada', cancelable: false }), 'no_presentada');
  assertEquals(estadoCita({ estado: 'confirmada', cancelable: false }), 'pasada');
});

Deno.test('errores: cada mensaje del servidor tiene su salida', () => {
  const casos: [string, string][] = [
    ['El hueco ya esta ocupado', 'hueco'],
    ['El hueco del asistente 2 ya esta ocupado', 'hueco'],
    ['El profesional no esta disponible', 'hueco'],
    ['Fuera de la antelacion minima', 'hueco'],
    ['Fuera del horario laboral', 'hueco'],
    ['El salon esta cerrado ese dia', 'hueco'],
    ['Este salon no admite reservas para el mismo dia', 'hueco'],
    ['Todavia no se puede reservar con tanta antelacion', 'hueco'],
    ['La verificación de seguridad es obligatoria. Por favor, inténtalo de nuevo.', 'captcha'],
    ['La verificacion de seguridad ha caducado o no es valida.', 'captcha'],
    ['Demasiados intentos desde esta conexión. Por favor, espera un minuto o contacta con el salón.', 'limite'],
    ['Ya tienes varias citas pendientes. Para mas reservas, contacta con el salon.', 'max_citas'],
    ['La reserva online no esta disponible en este momento. Llama al salon, por favor.', 'saturado'],
    ['No es posible completar la reserva online con estos datos.', 'bloqueado'],
    ['Indica un teléfono móvil válido para la confirmación de la cita.', 'telefono'],
    ['Indica tu nombre.', 'nombre'],
    ['Servicio no reservable', 'catalogo'],
    ['Profesional no valido', 'catalogo'],
    ['Ese profesional no realiza uno de los servicios elegidos', 'catalogo'],
    ['Portal no disponible', 'cerrado'],
    ['El servicio de reserva online no esta disponible temporalmente para este salon.', 'cerrado'],
    ['duplicate key value violates unique constraint', 'generico'],
    // A domicilio: los textos exactos de crear_cita_publica_domicilio y validar_reserva.
    ['Ese codigo postal queda fuera de la zona a domicilio', 'zona'],
    ['Falta la direccion de la cita a domicilio', 'direccion'],
    ['Falta el codigo postal de la cita a domicilio', 'direccion'],
    ['La direccion es demasiado larga', 'direccion'],
    ['Este salon ya no reserva citas a domicilio por internet', 'sin_domicilio'],
    ['Ese profesional no hace citas a domicilio', 'sin_domicilio'],
  ];
  for (const [mensaje, motivo] of casos) assertEquals(clasificarErrorReserva(mensaje), motivo, mensaje);
});

Deno.test('domicilio: los codigos postales se leen y comparan como el servidor', () => {
  assertEquals(leerCodigosPostales('28001, 28002 ;28001\n sw1a 1aa'), ['28001', '28002', 'SW1A', '1AA']);
  assertEquals(leerCodigosPostales('  '), []);
  assertEquals(normalizarCodigoPostal(' 28 001 '), '28001');
  assert(codigoPostalValido('28001'));
  assert(!codigoPostalValido('28'));
  assert(!codigoPostalValido('280 01!'));
  // Lista vacia: el salon va a cualquier sitio.
  assert(llegaA('99999', []));
  assert(llegaA(' 28001', ['28001']));
  assert(!llegaA('28003', ['28001', '28002']));
});

Deno.test('domicilio: direccion y tarifa', () => {
  assert(direccionValida('Calle Mayor 1'));
  assert(!direccionValida('   C/1 '));
  assert(!direccionValida('x'.repeat(241)));
  assertEquals(tarifaDe('5.00'), 5);
  assertEquals(tarifaDe('7,5'), 7.5);
  assertEquals(tarifaDe(null), 0);
  assertEquals(tarifaDe(-3), 0);
});

Deno.test('los valores del salon para una cita a domicilio, como los lee el servidor', async () => {
  const { defectosDomicilio } = await import('./domicilio.ts');
  assertEquals(defectosDomicilio(null), { ida: 20, vuelta: 20, tarifa: 0 });
  assertEquals(defectosDomicilio({ domicilioIdaMin: 0, domicilioVueltaMin: '35', domicilioTarifa: '7,5' }), { ida: 0, vuelta: 35, tarifa: 7.5 });
  // Basura y extremos: lo de siempre o el tope, nunca un numero imposible.
  assertEquals(defectosDomicilio({ domicilioIdaMin: -10, domicilioVueltaMin: 999, domicilioTarifa: 5000 }), { ida: 20, vuelta: 240, tarifa: 1000 });
  assertEquals(defectosDomicilio({ domicilioIdaMin: 12.5, domicilioTarifa: 'gratis' }), { ida: 20, vuelta: 20, tarifa: 0 });
});

Deno.test('domicilio: quien atiende en cada sitio, como slots_portal', async () => {
  const { atiendenEn, leerEquipoDomicilio, reglasEquipo } = await import('./domicilio.ts');
  const equipo = [{ id: 'ana' }, { id: 'beto' }, { id: 'carla' }];
  const fuera = { soloSalon: ['ana'], soloDomicilio: ['beto'] };
  assertEquals(atiendenEn(equipo, 'salon', fuera).map((p) => p.id), ['ana', 'carla']);
  assertEquals(atiendenEn(equipo, 'domicilio', fuera).map((p) => p.id), ['beto', 'carla']);
  // Sin listas (modulo apagado o portal viejo): todos en los dos sitios.
  assertEquals(atiendenEn(equipo, 'salon', {}).length, 3);
  // Lo guardado, limpio: «ambos» no se guarda y lo que no se entiende se ignora.
  assertEquals(leerEquipoDomicilio({ ana: 'salon', beto: 'domicilio', carla: 'ambos', dani: 'luna', eva: 3 }), { ana: 'salon', beto: 'domicilio' });
  assertEquals(leerEquipoDomicilio(['ana']), {});
  assertEquals(leerEquipoDomicilio(null), {});
  const r = reglasEquipo({ domicilioEquipo: { ana: 'salon', beto: 'domicilio' }, domicilioSinServicios: ['mechas', 'mechas', 7] }, true);
  assertEquals([r.donde('ana'), r.donde('beto'), r.donde('carla'), r.donde(null)], ['salon', 'domicilio', 'ambos', 'ambos']);
  assertEquals(r.sinDomicilio, ['mechas']);
  // Con el modulo apagado nadie queda fuera de nada: un modulo apagado no deja el salon sin gente.
  const apagado = reglasEquipo({ domicilioEquipo: { beto: 'domicilio' }, domicilioSinServicios: ['mechas'] }, false);
  assertEquals([apagado.donde('beto'), apagado.sinDomicilio.length], ['ambos', 0]);
});

Deno.test('domicilio: lo que no se hace en una casa', async () => {
  const { noVanADomicilio } = await import('./domicilio.ts');
  assertEquals(noVanADomicilio(['corte', 'mechas'], ['mechas', 'color']), ['mechas']);
  assertEquals(noVanADomicilio(['corte'], ['mechas']), []);
  assertEquals(noVanADomicilio(['corte'], null), []);
  // Quien solo va a domicilio y ya no atiende en el salon: se trata como un catalogo cambiado.
  assertEquals(clasificarErrorReserva('Ese profesional no atiende en el salon'), 'catalogo');
  assertEquals(clasificarErrorReserva('Ese servicio no se hace a domicilio'), 'sin_domicilio');
  assertEquals(clasificarErrorReserva('Ese profesional no hace citas a domicilio'), 'sin_domicilio');
});

Deno.test('domicilio: zonas con otro precio y otro trayecto, como viaje_domicilio', async () => {
  const { codigoPostalDe, leerZonas, viajeA } = await import('./domicilio.ts');
  const general = { ida: 20, vuelta: 15, tarifa: 5 };
  // Lo mismo que limpia config_domicilio(): sin codigos no es zona, lo que no apunta es lo general,
  // los codigos sin espacios y un codigo escrito como numero tambien vale.
  const zonas = leerZonas([
    { nombre: ' Centro ', codigos: ['28013', ' 28014', '28013'], tarifa: 8, ida: 30, vuelta: 25 },
    { nombre: 'Cerca', codigos: ['28001'], tarifa: 0, ida: 5, vuelta: 5 },
    { nombre: 'Vacia', codigos: [] },
    'basura',
    ['28099'],
    { codigos: ['28015', 28016] },
  ], general);
  assertEquals(zonas.map((z) => [z.nombre, z.codigos, z.tarifa, z.ida, z.vuelta]), [
    ['Centro', ['28013', '28014'], 8, 30, 25],
    ['Cerca', ['28001'], 0, 5, 5],
    ['', ['28015', '28016'], 5, 20, 15],
  ]);
  assertEquals(leerZonas(null, general), []);

  // «Donde vas» solo nombra 28002. Una zona siempre se atiende; fuera de todo, null.
  const codigos = ['28002'];
  assertEquals(viajeA('28013', general, codigos, zonas), { tarifa: 8, ida: 30, vuelta: 25, zona: 'Centro' });
  assertEquals(viajeA(' 28014', general, codigos, zonas)?.tarifa, 8);
  assertEquals(viajeA('28001', general, codigos, zonas), { tarifa: 0, ida: 5, vuelta: 5, zona: 'Cerca' });
  assertEquals(viajeA('28002', general, codigos, zonas), { tarifa: 5, ida: 20, vuelta: 15, zona: null });
  assertEquals(viajeA('28099', general, codigos, zonas), null);
  // Sin «Donde vas», lo que no es zona va con lo general.
  assertEquals(viajeA('28099', general, [], zonas)?.tarifa, 5);

  // El codigo postal de una direccion guardada (crear_cita_publica_domicilio lo pone al final).
  assertEquals(codigoPostalDe('Calle de la Prueba 1, 28013'), '28013');
  assertEquals(codigoPostalDe('Calle Mayor 12, 3B'), null);
});
