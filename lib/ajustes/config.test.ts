// Ejecutar: deno test --allow-read --allow-env --sloppy-imports --no-check lib/ajustes/config.test.ts
import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  DEFECTOS, cambiosDeZona, conDefectos, esValorGuardable, fusionarCambios, intervaloEfectivo, normalizarPlantillas, slugDe,
} from './config';
import {
  contrasteConBlanco, efectoAntelacion, efectoComision, efectoIntervalo, efectoListaEspera, efectoNoMolestar,
  efectoPropinas, efectoRecordatorio, efectoSenal, euros,
} from './efectos';

Deno.test('una reserva entra confirmada salvo que el salon pida revisarla', () => {
  assertEquals(DEFECTOS.confirmacionModo, 'auto');
  assertEquals(DEFECTOS.solapamiento, 'siempre');
});

Deno.test('los defectos dicen lo mismo que el servidor', () => {
  // Valores de los coalesce desplegados y de reglas_reserva. Si cambia uno, cambian los dos.
  const servidor: Partial<typeof DEFECTOS> = {
    comisionBase: 15, comisionBaseImporte: 'neto', comisionAddons: true, comisionPropinas: false,
    antelacionGlobal: 0, antelacionMax: 60, permitirMismoDia: true, slotInterval: 15, reposoMargen: 0, aprovecharReposo: true,
    notifConfirmacionActiva: true, notifRecordatorioActiva: true, notifRecordatorioHoras: 24, notifResenaActiva: true,
    notifSenalActiva: true, notifRetrasoActiva: true, notifCumpleanosActiva: false, notifCumpleanosDescuentoPct: 0,
    notifNoMolestar: false, notifNoMolestarInicio: '22:00', notifNoMolestarFin: '08:00',
    listaEsperaMatchingActivo: false, listaEsperaVentanaMin: 30, listaEsperaMaxBloqueoHoras: 2, listaEsperaAntelacionMinHoras: 4,
    listaEsperaDesbloqueoDesde: 'primer_aviso', listaEsperaOfertaPideSenal: false, listaEsperaAvisarCaducado: false,
    depositoDinamicoActivo: false, depositoModoClasificacion: 'ambos', depositoFactorRiesgo: 2,
    depositoUmbralFiableCompletadas: 3, depositoUmbralAltoNoShows: 2, depositoVipExento: true,
    depositoModoFianza: 'cobro', depositoNoShowCapturaAuto: true, propinasActivo: false,
    mi_jornada_mostrar_importes: true, mi_jornada_mostrar_comision: false, completarManual: false,
    control_horario_exigir_fichaje: false, control_horario_bloquear: false, control_horario_jornada_semanal: 40,
    control_horario_zona: 'Europe/Madrid', merma_pct: 8,
  };
  for (const [clave, valor] of Object.entries(servidor)) {
    assertEquals(DEFECTOS[clave as keyof typeof DEFECTOS], valor, clave);
  }
  assertEquals(DEFECTOS.propinasSugeridas, [5, 10, 15]);
});

Deno.test('abrir Ajustes y tocar una clave no escribe ningun defecto', () => {
  // Es el caso que importa: un salon sin `confirmacionModo` no puede ganar esa clave por guardar otra.
  const fila = { notifRecordatorioHoras: 48 };
  const enPantalla = conDefectos(fila);
  assertEquals(enPantalla.confirmacionModo, 'auto');
  const escrito = fusionarCambios(fila, { notifResenaActiva: false });
  assertEquals(escrito, { notifRecordatorioHoras: 48, notifResenaActiva: false });
  assert(!('confirmacionModo' in escrito));
  assert(!('solapamiento' in escrito));
});

Deno.test('guardar no pisa lo que han escrito otras pantallas', () => {
  const ahora = { bienvenidaVista: true, presupuesto_reply_to: 'salon', catalogoAlergias: ['Látex'] };
  const escrito = fusionarCambios(ahora, { notifResenaActiva: false });
  assertEquals(escrito.bienvenidaVista, true);
  assertEquals(escrito.presupuesto_reply_to, 'salon');
  assertEquals(escrito.catalogoAlergias, ['Látex']);
});

Deno.test('funciona aunque el salon aun no tenga fila', () => {
  assertEquals(fusionarCambios(null, { a: 1 }), { a: 1 });
  assertEquals(conDefectos(null).comisionBase, 15);
});

Deno.test('lo guardado manda sobre los defectos', () => {
  assertEquals(conDefectos({ confirmacionModo: 'manual' }).confirmacionModo, 'manual');
});

Deno.test('un campo a medio escribir no se guarda', () => {
  assertEquals(esValorGuardable('notifRecordatorioHoras', ''), false);
  assertEquals(esValorGuardable('notifRecordatorioHoras', undefined), false);
  assertEquals(esValorGuardable('notifRecordatorioHoras', Number.NaN), false);
  assertEquals(esValorGuardable('notifRecordatorioHoras', 0), true);
  assertEquals(esValorGuardable('completarManual', false), true);
});

Deno.test('un texto se puede vaciar', () => {
  assertEquals(esValorGuardable('email', ''), true);
  assertEquals(esValorGuardable('nombre', ''), true);
});

Deno.test('una sola zona horaria escribe las dos claves', () => {
  assertEquals(cambiosDeZona('Atlantic/Canary'), { timezone: 'Atlantic/Canary', control_horario_zona: 'Atlantic/Canary' });
});

Deno.test('el intervalo se ensena como lo aplica reglas_reserva', () => {
  assertEquals(intervaloEfectivo(15), 15);
  assertEquals(intervaloEfectivo(30), 30);
  assertEquals(intervaloEfectivo(60), 30);
  assertEquals(intervaloEfectivo(undefined), 15);
  assertEquals(intervaloEfectivo(10), 15);
});

Deno.test('las plantillas se leen sea cual sea su forma', () => {
  assertEquals(normalizarPlantillas([{ nombre: 'A', texto: 'B' }]), [{ nombre: 'A', texto: 'B' }]);
  assertEquals(normalizarPlantillas(['Prefiere secado sin plancha.']), [{ nombre: 'Prefiere secado sin plancha.', texto: 'Prefiere secado sin plancha.' }]);
  assertEquals(
    normalizarPlantillas([{ nombre: 'Rubio ceniza', producto: 'Igora Royal', tono: '9.1 + 10.1', tiempo: 35 }]),
    [{ nombre: 'Rubio ceniza', texto: 'Igora Royal · 9.1 + 10.1 · 35 min' }],
  );
  assertEquals(normalizarPlantillas(['', null, 7, {}]), []);
  assertEquals(normalizarPlantillas('no'), []);
  assertEquals(normalizarPlantillas(['x'.repeat(60)])[0].nombre.length, 40);
});

Deno.test('slugDe deja un enlace valido', () => {
  assertEquals(slugDe('Peluquería Ñandú & Co.'), 'peluqueria-nandu-co');
  assertEquals(slugDe('  --Studio Norte--  '), 'studio-norte');
  assertEquals(slugDe('x'.repeat(60)).length, 40);
});

Deno.test('euros sin decimales de mas', () => {
  assertEquals(euros(40), '40 €');
  assertEquals(euros(6.2), '6,20 €');
  assertEquals(euros(6.199), '6,20 €');
});

Deno.test('el recordatorio dice cuando sale de verdad', () => {
  assertEquals(efectoRecordatorio(24), 'Una cita del jueves a las 17:00 recibe el aviso el miércoles a las 17:00.');
  assertEquals(efectoRecordatorio(48), 'Una cita del jueves a las 17:00 recibe el aviso el martes a las 17:00.');
  assertEquals(efectoRecordatorio(2), 'Una cita del jueves a las 17:00 recibe el aviso ese mismo día a las 15:00.');
  assertEquals(efectoRecordatorio(20), 'Una cita del jueves a las 17:00 recibe el aviso el miércoles a las 21:00.');
});

Deno.test('la comision se calcula igual que comision_de_fichas', () => {
  assertEquals(efectoComision(15, 'bruto'), 'Por 50 € cobrados, 7,50 € para quien lo hace.');
  assertEquals(efectoComision(15, 'neto'), 'Por 50 € cobrados, 6,20 € para quien lo hace.');
  assertEquals(efectoComision(15, 'neto', 10), 'Por 50 € cobrados, 6,82 € para quien lo hace.');
});

Deno.test('los demas efectos', () => {
  assertEquals(efectoPropinas([5, 10, 15]), 'Sobre 40 €: 2 €, 4 € o 6 €.');
  assertEquals(efectoNoMolestar('22:00', '08:00'), 'Lo que toque entre las 22:00 y las 08:00 sale a las 08:00.');
  assertEquals(efectoSenal(2, 3, 2), 'Con una señal de 10 €: nada tras 3 citas sin fallar, 20 € si ha fallado y todo el servicio a partir de 2 fallos.');
  assertEquals(efectoListaEspera(30, 2), 'Da tiempo a ofrecer el hueco a 4 clientas, una detrás de otra.');
  assertEquals(efectoListaEspera(180, 1), 'Da tiempo a ofrecer el hueco a una sola clienta.');
  assertEquals(efectoIntervalo(30), 'El portal ofrece las 10:00, las 10:30, las 11:00…');
  assertEquals(efectoAntelacion(0), 'Se puede reservar hasta el último momento.');
  assertEquals(efectoAntelacion(60), 'A las 10:00, la primera hora que se puede reservar es las 11:00.');
  assertEquals(efectoAntelacion(1440), 'A las 10:00, la primera hora libre es la de mañana a las 10:00.');
});

Deno.test('el contraste distingue un color legible de uno que no', () => {
  assert(contrasteConBlanco('#D83A00') >= 4.5);
  assert(contrasteConBlanco('#F5D000') < 4.5);
  assertEquals(contrasteConBlanco('rojo'), 21);
});
