import { assertEquals } from 'jsr:@std/assert';
import {
  aplicarSugerencia, direccionCompleta, enlaceDeReservas, enlaceLegible, instanteDeSalon, palabraPropia, patronBusqueda, salonVacio,
  slugDeNombre, slugsCandidatos, sugerenciaDesde, telefonoEnFormato, telefonoLegible, telefonoValido, textoParaCompartir, zonaHoraria,
} from './salon';

Deno.test('la busqueda no depende de las tildes', () => {
  assertEquals(patronBusqueda('Peluquería Ana'), 'P_l_q__r__ _n_');
  assertEquals(patronBusqueda('Peluqueria Ana'), 'P_l_q__r__ _n_');
});

Deno.test('un texto corto va literal y lo escrito no mete comodines', () => {
  assertEquals(patronBusqueda('Ana'), 'Ana');
  assertEquals(patronBusqueda('  Ana%  '), 'Ana');
});

Deno.test('la palabra propia salta lo que no distingue', () => {
  assertEquals(palabraPropia('Peluquería Ana Martínez'), 'Martínez');
  assertEquals(palabraPropia('Peluquería de la Salón'), null);
});

Deno.test('una sugerencia sin telefono no borra el del alta', () => {
  const s = { ...salonVacio(), telefono: '+34600111222' };
  const g = sugerenciaDesde({ nombre: 'Salón Ana', direccion: 'Calle Mayor 12', ciudad: 'Madrid' })!;
  const r = aplicarSugerencia(s, g);
  assertEquals(r.telefono, '+34600111222');
  assertEquals(r.direccion, 'Calle Mayor 12, Madrid');
});

Deno.test('la ciudad no se repite si la direccion ya la dice', () => {
  assertEquals(direccionCompleta({ direccion: 'Gran Vía 1, Madrid', ciudad: 'Madrid' }), 'Gran Vía 1, Madrid');
  assertEquals(direccionCompleta({ direccion: '', ciudad: 'Madrid' }), 'Madrid');
});

Deno.test('los telefonos quedan como estan guardados casi todos', () => {
  assertEquals(telefonoEnFormato('600 111 222'), '+34600111222');
  assertEquals(telefonoEnFormato('+34 600-111-222'), '+34600111222');
  assertEquals(telefonoEnFormato('0034600111222'), '+34600111222');
  assertEquals(telefonoEnFormato('910000000'), '+34910000000');
  assertEquals(telefonoEnFormato('123'), '');
  assertEquals(telefonoLegible('+34600111222'), '600 111 222');
  assertEquals(telefonoValido(''), true);
  assertEquals(telefonoValido('12'), false);
});

Deno.test('Canarias sale del codigo postal, no del navegador', () => {
  assertEquals(zonaHoraria('35001', '', 'Europe/Madrid'), 'Atlantic/Canary');
  assertEquals(zonaHoraria('38001', '', null), 'Atlantic/Canary');
  assertEquals(zonaHoraria('', 'Las Palmas', null), 'Atlantic/Canary');
  assertEquals(zonaHoraria('28001', '', 'Atlantic/Canary'), 'Europe/Madrid');
  assertEquals(zonaHoraria('', '', 'Atlantic/Canary'), 'Atlantic/Canary');
  assertEquals(zonaHoraria('', '', 'America/Bogota'), 'Europe/Madrid');
});

Deno.test('el slug es legible y cabe', () => {
  assertEquals(slugDeNombre('Peluquería Ñandú & Co.'), 'peluqueria-nandu-co');
  assertEquals(slugDeNombre('!!!'), 'salon');
  assertEquals(slugDeNombre('a'.repeat(60)).length, 40);
});

Deno.test('los intentos de slug no se repiten y siempre caben', () => {
  const l = slugsCandidatos('Salón Ana', 'Madrid', 'x7f2');
  assertEquals(l, ['salon-ana', 'salon-ana-madrid', 'salon-ana-2', 'salon-ana-3', 'salon-ana-x7f2']);
  for (const s of slugsCandidatos('a'.repeat(60), 'Madrid', 'x7f2')) assertEquals(s.length <= 40, true);
});

Deno.test('el enlace es el de la ruta real del portal', () => {
  const e = enlaceDeReservas('https://www.mechaa.es/', 'salon-ana');
  assertEquals(e, 'https://www.mechaa.es/app/r/salon-ana');
  assertEquals(enlaceLegible(e), 'mechaa.es/app/r/salon-ana');
  assertEquals(textoParaCompartir('Salón Ana', e), `Ya puedes pedir cita en Salón Ana desde aquí: ${e}`);
  assertEquals(textoParaCompartir('  ', e), `Ya puedes pedir cita desde aquí: ${e}`);
});

Deno.test('la hora de una cita es la del salon, no la del navegador', () => {
  assertEquals(instanteDeSalon('2026-11-12', '10:30', 'Europe/Madrid').toISOString(), '2026-11-12T09:30:00.000Z');
  assertEquals(instanteDeSalon('2026-07-14', '10:30', 'Europe/Madrid').toISOString(), '2026-07-14T08:30:00.000Z');
  assertEquals(instanteDeSalon('2026-11-12', '10:30', 'Atlantic/Canary').toISOString(), '2026-11-12T10:30:00.000Z');
  assertEquals(instanteDeSalon('2026-07-14', '10:30', 'Atlantic/Canary').toISOString(), '2026-07-14T09:30:00.000Z');
});
