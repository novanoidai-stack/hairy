import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  arrastreAlAlargar,
  avisoDeCierre,
  chequearCandidata,
  citasEnReposo,
  claveDia,
  conflictoEnCadena,
  desplazarAnidadas,
  esServicioQuimico,
  etiquetaBloqueo,
  excedeReposoAnfitrion,
  fechaConHora,
  hhmm,
  lineasConsumoFormula,
  marcasDesde,
  mezclarCambios,
  mismoValor,
  precioEfectivo,
  textoDuracion,
  tiemposDeCita,
  tiemposEfectivos,
  tonoDesdeFicha,
  totalMin,
  type CitaDia,
} from './reglasCita.ts';

const iso = (h: string) => new Date(`2026-11-06T${h}:00`).toISOString();

function cita(id: string, ini: string, fin: string, extra: Partial<CitaDia> = {}): CitaDia {
  return {
    id,
    inicio: iso(ini),
    fin: iso(fin),
    profesional_id: 'P1',
    estado: 'confirmada',
    ...extra,
  };
}

Deno.test('tiempos de una cita con reposo y segundo tramo', () => {
  const c = { inicio: iso('10:00'), fin_activa: iso('10:30'), fin_espera: iso('11:05'), fin: iso('11:30') };
  assertEquals(tiemposDeCita(c), { activo: 30, espera: 35, activo2: 25 });
});

Deno.test('una cita sin fases es toda trabajo, nunca millones de minutos', () => {
  assertEquals(tiemposDeCita({ inicio: iso('10:00'), fin: iso('10:45') }), { activo: 45, espera: 0, activo2: 0 });
});

Deno.test('una cita de duracion cero no da negativos ni cero activo', () => {
  assertEquals(tiemposDeCita({ inicio: iso('10:00'), fin: iso('10:00') }).activo, 5);
});

Deno.test('marcas y tiempos son inversas', () => {
  const t = { activo: 30, espera: 35, activo2: 25 };
  const m = marcasDesde(new Date(iso('10:00')), t);
  assertEquals(
    tiemposDeCita({
      inicio: m.inicio.toISOString(),
      fin_activa: m.finActiva.toISOString(),
      fin_espera: m.finEspera.toISOString(),
      fin: m.fin.toISOString(),
    }),
    t,
  );
  assertEquals(totalMin(t), 90);
});

Deno.test('la duracion del profesional gana a la del catalogo', () => {
  const srv = { duracion_activa_min: 30, duracion_espera_min: 10, duracion_activa_extra_min: 5 };
  assertEquals(tiemposEfectivos(srv), { activo: 30, espera: 10, activo2: 5 });
  assertEquals(
    tiemposEfectivos(srv, null, { duracion_activa_min: 40 }),
    { activo: 40, espera: 10, activo2: 5 },
  );
  assertEquals(
    tiemposEfectivos(srv, { duracion: 50, duracion_espera_min: 0 }, { duracion_activa_min: 40 }),
    { activo: 50, espera: 0, activo2: 5 },
  );
});

Deno.test('sin servicio la duracion es la de siempre: 30 minutos', () => {
  assertEquals(tiemposEfectivos(null), { activo: 30, espera: 0, activo2: 0 });
});

Deno.test('precio con override, y texto que viene de numeric', () => {
  assertEquals(precioEfectivo({ precio: '32.50' }), 32.5);
  assertEquals(precioEfectivo({ precio: 32 }, { precio: 40 }), 40);
  assertEquals(precioEfectivo(null), 0);
});

Deno.test('textoDuracion', () => {
  assertEquals(textoDuracion(45), '45 min');
  assertEquals(textoDuracion(60), '1 h');
  assertEquals(textoDuracion(75), '1 h 15');
  assertEquals(textoDuracion(0), '0 min');
});

Deno.test('hhmm y fechaConHora son locales', () => {
  const d = fechaConHora(new Date('2026-11-06T12:00:00'), '09:05');
  assertEquals(hhmm(d), '09:05');
  assertEquals(claveDia(d), '2026-11-06');
});

Deno.test('quimico: por nombre y por categoria, sin distinguir mayusculas', () => {
  assert(esServicioQuimico('Mechas Balayage'));
  assert(esServicioQuimico('Retoque de raiz', 'Coloración'));
  assert(esServicioQuimico('Tratamiento', 'Técnico'));
  assertEquals(esServicioQuimico('Corte de pelo', 'Corte'), false);
  assertEquals(esServicioQuimico(null), false);
});

Deno.test('citas dentro del reposo: del mismo profesional y enteras dentro', () => {
  const host = cita('H', '10:00', '12:00', { fin_activa: iso('10:30'), fin_espera: iso('11:30') });
  const dia = [
    host,
    cita('dentro', '10:40', '11:10'),
    cita('sale', '11:00', '11:45'),
    cita('otroProf', '10:40', '11:10', { profesional_id: 'P2' }),
    cita('anulada', '10:40', '11:10', { estado: 'cancelada' }),
  ];
  assertEquals(citasEnReposo(host, dia).map((c) => c.id), ['dentro']);
});

Deno.test('sin reposo no hay nada dentro', () => {
  const sinFases = cita('H', '10:00', '12:00');
  assertEquals(citasEnReposo(sinFases, [cita('x', '10:40', '11:10')]), []);
  const reposoCero = cita('H', '10:00', '12:00', { fin_activa: iso('11:00'), fin_espera: iso('11:00') });
  assertEquals(citasEnReposo(reposoCero, [cita('x', '11:00', '11:00')]), []);
});

Deno.test('RN-AG-013: el activo de una anidada no se sale del reposo', () => {
  const host = cita('H', '10:00', '12:00', { fin_activa: iso('10:30'), fin_espera: iso('11:30') });
  const inicio = new Date(iso('11:00'));
  assertEquals(excedeReposoAnfitrion('X', 'P1', inicio, new Date(iso('11:30')), [host]), false);
  assertEquals(excedeReposoAnfitrion('X', 'P1', inicio, new Date(iso('11:31')), [host]), true);
  assertEquals(excedeReposoAnfitrion('X', 'P2', inicio, new Date(iso('11:31')), [host]), false);
  assertEquals(excedeReposoAnfitrion('H', 'P1', inicio, new Date(iso('11:31')), [host]), false);
});

const marcasDe = (ini: string, fin: string) => marcasDesde(new Date(iso(ini)), {
  activo: (new Date(iso(fin)).getTime() - new Date(iso(ini)).getTime()) / 60000,
  espera: 0,
  activo2: 0,
});

Deno.test('sin nada que decir, no se dice nada', () => {
  const r = chequearCandidata(marcasDe('10:00', '10:30'), {
    nombreProf: 'Laura',
    modo: 'reposo',
    profesionalId: 'P1',
    bloqueos: [],
    citas: [],
  });
  assertEquals(r, { avisos: [], rechazos: [], solapa: false, ocupacion: 'libre' });
});

Deno.test('los tres motivos salen juntos, en una sola pregunta', () => {
  const r = chequearCandidata(marcasDe('10:00', '10:30'), {
    nombreProf: 'Laura',
    modo: 'siempre',
    profesionalId: 'P1',
    bloqueos: [{ profesional_id: 'P1', inicio: iso('09:00'), fin: iso('11:00'), tipo: 'vacaciones' }],
    citas: [cita('X', '10:15', '10:45')],
    errHorario: 'Fuera del horario laboral (09:00-14:00)',
  });
  assertEquals(r.solapa, true);
  assertEquals(r.avisos, [
    'Laura tiene una ausencia a esa hora: Vacaciones.',
    'Laura está fuera de su horario (09:00-14:00).',
    'Laura ya tiene otra clienta a esa hora.',
  ]);
});

Deno.test('el motivo escrito gana a la etiqueta del tipo', () => {
  const r = chequearCandidata(marcasDe('10:00', '10:30'), {
    nombreProf: 'Laura',
    modo: 'reposo',
    profesionalId: 'P1',
    bloqueos: [{ inicio: iso('10:00'), fin: iso('11:00'), tipo: 'otro', motivo: 'Dentista' }],
    citas: [],
  });
  assertEquals(r.avisos, ['Laura tiene una ausencia a esa hora: Dentista.']);
});

Deno.test('el bloqueo de otro profesional no cuenta', () => {
  const r = chequearCandidata(marcasDe('10:00', '10:30'), {
    nombreProf: 'Laura',
    modo: 'reposo',
    profesionalId: 'P1',
    bloqueos: [{ profesional_id: 'P2', inicio: iso('10:00'), fin: iso('11:00'), tipo: 'baja' }],
    citas: [],
  });
  assertEquals(r.avisos, []);
});

Deno.test('un bloqueo que toca justo el borde no pisa', () => {
  const r = chequearCandidata(marcasDe('10:00', '10:30'), {
    nombreProf: 'Laura',
    modo: 'reposo',
    profesionalId: 'P1',
    bloqueos: [{ inicio: iso('10:30'), fin: iso('11:00'), tipo: 'baja' }],
    citas: [],
  });
  assertEquals(r.avisos, []);
});

Deno.test('al mover, la propia cita no choca consigo misma', () => {
  const r = chequearCandidata(marcasDe('10:00', '10:30'), {
    nombreProf: 'Laura',
    modo: 'nunca',
    profesionalId: 'P1',
    bloqueos: [],
    citas: [cita('yo', '10:15', '10:45')],
    excluirId: 'yo',
  });
  assertEquals(r.solapa, false);
});

Deno.test('caer dentro del reposo de otra no es solape', () => {
  const host = cita('H', '10:00', '12:00', { fin_activa: iso('10:30'), fin_espera: iso('11:30') });
  const r = chequearCandidata(marcasDe('10:40', '11:10'), {
    nombreProf: 'Laura',
    modo: 'reposo',
    profesionalId: 'P1',
    bloqueos: [],
    citas: [host],
  });
  assertEquals(r.solapa, false);
  assertEquals(r.rechazos, []);
  assertEquals(r.ocupacion, 'reposo');
});

Deno.test('con solapamiento nunca, dentro de un reposo tampoco', () => {
  const host = cita('H', '10:00', '12:00', { fin_activa: iso('10:30'), fin_espera: iso('11:30') });
  const r = chequearCandidata(marcasDe('10:40', '11:10'), {
    nombreProf: 'Laura',
    modo: 'nunca',
    profesionalId: 'P1',
    bloqueos: [],
    citas: [host],
  });
  assertEquals(r.rechazos, ['Esa hora cae en un reposo de Laura y tu salón no permite citas dentro de un reposo.']);
  assertEquals(r.avisos, []);
  assertEquals(r.solapa, false);
});

Deno.test('con solapamiento reposo, encima no se puede forzar', () => {
  const r = chequearCandidata(marcasDe('10:00', '10:30'), {
    nombreProf: 'Laura',
    modo: 'reposo',
    profesionalId: 'P1',
    bloqueos: [],
    citas: [cita('X', '10:00', '10:30')],
  });
  assertEquals(r.solapa, false);
  assertEquals(r.avisos, []);
  assertEquals(r.rechazos.length, 1);
});

Deno.test('con solapamiento siempre, encima es un aviso que se puede forzar', () => {
  const r = chequearCandidata(marcasDe('10:00', '10:30'), {
    nombreProf: 'Laura',
    modo: 'siempre',
    profesionalId: 'P1',
    bloqueos: [],
    citas: [cita('X', '10:00', '10:30')],
  });
  assertEquals(r.solapa, true);
  assertEquals(r.rechazos, []);
  assertEquals(r.avisos, ['Laura ya tiene otra clienta a esa hora.']);
});

Deno.test('un rechazo no se come los avisos: se ven los dos', () => {
  const r = chequearCandidata(marcasDe('10:00', '10:30'), {
    nombreProf: 'Laura',
    modo: 'nunca',
    profesionalId: 'P1',
    bloqueos: [],
    citas: [cita('X', '10:00', '10:30')],
    errHorario: 'Fuera del horario laboral (16:00-20:00)',
  });
  assertEquals(r.rechazos.length, 1);
  assertEquals(r.avisos.length, 1);
});

Deno.test('con varias citas el aviso dice cual', () => {
  const r = chequearCandidata(marcasDe('10:00', '10:30'), {
    nombreProf: 'Laura',
    modo: 'siempre',
    sufijo: ' (servicio 2)',
    profesionalId: 'P1',
    bloqueos: [],
    citas: [cita('X', '10:00', '10:30')],
  });
  assertEquals(r.avisos, ['Laura (servicio 2) ya tiene otra clienta a esa hora.']);
});

Deno.test('aviso de cierre con y sin motivo', () => {
  assertEquals(avisoDeCierre(null), null);
  assertEquals(avisoDeCierre({}), 'El salón está cerrado ese día.');
  assertEquals(avisoDeCierre({ motivo: 'Navidad' }), 'El salón está cerrado ese día (Navidad).');
});

Deno.test('etiquetaBloqueo cae en el tipo crudo si no lo conoce', () => {
  assertEquals(etiquetaBloqueo('reunion'), 'Reunión');
  assertEquals(etiquetaBloqueo('raro'), 'raro');
  assertEquals(etiquetaBloqueo(null), 'Ausencia');
});

Deno.test('lo que estaba en el reposo se mueve con el tiempo activo', () => {
  const host = cita('H', '10:00', '12:00', { fin_activa: iso('10:30'), fin_espera: iso('11:30') });
  const nidada = cita('N', '10:40', '11:10', { fin_activa: iso('11:10'), fin_espera: iso('11:10') });
  const r = desplazarAnidadas(host, new Date(iso('10:45')), [host, nidada, cita('fuera', '12:00', '12:30')], 'P1');
  assertEquals(r, [{
    id: 'N',
    inicio: iso('10:55'),
    fin: iso('11:25'),
    fin_activa: iso('11:25'),
    fin_espera: iso('11:25'),
  }]);
});

Deno.test('sin cambio de activo no se mueve nada', () => {
  const host = cita('H', '10:00', '12:00', { fin_activa: iso('10:30'), fin_espera: iso('11:30') });
  assertEquals(desplazarAnidadas(host, new Date(iso('10:30')), [host, cita('N', '10:40', '11:10')], 'P1'), []);
});

Deno.test('una anidada ya terminada no se arrastra', () => {
  const host = cita('H', '10:00', '12:00', { fin_activa: iso('10:30'), fin_espera: iso('11:30') });
  const r = desplazarAnidadas(host, new Date(iso('10:45')), [cita('N', '10:40', '11:10', { estado: 'completada' })], 'P1');
  assertEquals(r, []);
});

Deno.test('alargar sin pisar a nadie no mueve nada', () => {
  const c = cita('A', '10:00', '10:30');
  assertEquals(arrastreAlAlargar(c, new Date(iso('10:45')), [c, cita('B', '11:00', '11:30')], 'P1'), null);
});

Deno.test('acortar nunca arrastra', () => {
  const c = cita('A', '10:00', '10:30');
  assertEquals(arrastreAlAlargar(c, new Date(iso('10:15')), [c, cita('B', '10:30', '11:00')], 'P1'), null);
});

Deno.test('alargar empuja solo lo justo y se corta en el primer hueco', () => {
  const c = cita('A', '10:00', '10:30');
  const r = arrastreAlAlargar(
    c,
    new Date(iso('10:45')),
    [c, cita('B', '10:30', '11:00'), cita('C', '11:30', '12:00')],
    'P1',
  );
  assertEquals(r?.minutos, 15);
  assertEquals(r?.updates.map((u) => u.id), ['B']);
  assertEquals(r?.updates[0].inicio, iso('10:45'));
  assertEquals(r?.updates[0].fin, iso('11:15'));
});

Deno.test('lo cancelado o de otro profesional no se arrastra', () => {
  const c = cita('A', '10:00', '10:30');
  const r = arrastreAlAlargar(
    c,
    new Date(iso('10:45')),
    [cita('B', '10:30', '11:00', { estado: 'cancelada' }), cita('C', '10:30', '11:00', { profesional_id: 'P2' })],
    'P1',
  );
  assertEquals(r, null);
});

Deno.test('conflicto con el eslabon anterior y el siguiente, con sus minutos', () => {
  const a = { ...cita('A', '10:00', '10:45'), orden_en_grupo: 0 };
  const b = { ...cita('B', '10:30', '11:15'), orden_en_grupo: 1 };
  const c = { ...cita('C', '11:00', '11:30'), orden_en_grupo: 2 };
  const r = conflictoEnCadena(b, [a, b, c]);
  assertEquals(r?.anterior?.cita.id, 'A');
  assertEquals(r?.anterior?.minutos, 15);
  assertEquals(r?.siguiente?.cita.id, 'C');
  assertEquals(r?.siguiente?.minutos, 15);
});

Deno.test('una cadena que se toca en el borde no choca', () => {
  const a = { ...cita('A', '10:00', '10:30'), orden_en_grupo: 0 };
  const b = { ...cita('B', '10:30', '11:00'), orden_en_grupo: 1 };
  assertEquals(conflictoEnCadena(b, [a, b]), null);
});

Deno.test('un tramo cancelado no choca con nadie', () => {
  const a = { ...cita('A', '10:00', '10:45', { estado: 'cancelada' }), orden_en_grupo: 0 };
  const b = { ...cita('B', '10:30', '11:00'), orden_en_grupo: 1 };
  assertEquals(conflictoEnCadena(b, [a, b]), null);
});

Deno.test('consumo: gramos escritos en varias formas', () => {
  const r = lineasConsumoFormula('30g 7/0 + 15,5 gramos 8/1', 'Wella');
  assertEquals(r.estimado, false);
  assertEquals(r.lineas, [
    { gramos: 30, tono: '7/0', marca: 'Wella' },
    { gramos: 15.5, tono: '8/1', marca: 'Wella' },
  ]);
});

Deno.test('consumo: sin gramos se estima y se dice', () => {
  const r = lineasConsumoFormula('Rubio medio', '');
  assertEquals(r.estimado, true);
  assertEquals(r.lineas, [{ gramos: 60, tono: 'Rubio medio', marca: undefined }]);
});

Deno.test('tono desde la ficha tecnica', () => {
  assertEquals(tonoDesdeFicha([{ gramos: 30, numero: '7/0' }, { gramos: 10, tono: '8/1' }], 20), '30g 7/0 + 10g 8/1 + 20 vol');
  assertEquals(tonoDesdeFicha(null, 30), '30 vol');
  assertEquals(tonoDesdeFicha(null), '');
});

Deno.test('mezcla: lo que cambio fuera entra, lo tocado aqui se respeta', () => {
  const base = { prof: 'A', notas: '', t: { a: 30 } };
  const mio = { prof: 'A', notas: 'nota nueva', t: { a: 30 } };
  const remoto = { prof: 'B', notas: '', t: { a: 45 } };
  assertEquals(mezclarCambios(mio, base, remoto), { prof: 'B', notas: 'nota nueva', t: { a: 45 } });
});

Deno.test('mezcla: si los dos tocan lo mismo gana quien esta delante', () => {
  assertEquals(mezclarCambios({ prof: 'C' }, { prof: 'A' }, { prof: 'B' }), { prof: 'C' });
});

Deno.test('mismoValor: la misma hora escrita de dos formas es la misma', () => {
  assertEquals(mismoValor('2026-11-06T12:00:00+00:00', '2026-11-06T12:00:00.000Z'), true);
  assertEquals(mismoValor('2026-11-06T12:00:00+00:00', '2026-11-06T12:30:00.000Z'), false);
  assertEquals(mismoValor('confirmada', 'confirmada'), true);
  assertEquals(mismoValor('2', '3'), false);
  assertEquals(mismoValor(null, undefined), false);
  assertEquals(mismoValor({ a: 1 }, { a: 1 }), true);
});

// --- Citas a domicilio: el trayecto ocupa ----------------------------------------

const base = { nombreProf: 'Laura', profesionalId: 'P1', bloqueos: [] };

Deno.test('domicilio: no se puede dar una cita encima del trayecto de ida de otra', () => {
  const fuera = cita('D', '10:45', '11:30', { traslado_antes_min: 30 });
  const r = chequearCandidata(marcasDe('10:00', '10:30'), { ...base, modo: 'siempre', citas: [fuera] });
  assertEquals(r.ocupacion, 'encima');
  assertEquals(r.solapa, true);
  assertEquals(r.avisos, ['Laura va o vuelve de una cita a domicilio a esa hora.']);
});

Deno.test('domicilio: sin trayecto, esas mismas horas estan libres', () => {
  const enSalon = cita('D', '10:45', '11:30');
  const r = chequearCandidata(marcasDe('10:00', '10:30'), { ...base, modo: 'siempre', citas: [enSalon] });
  assertEquals(r.ocupacion, 'libre');
});

Deno.test('domicilio: el trayecto de la que se coloca tambien choca, y en modo reposo no se fuerza', () => {
  const antes = cita('X', '10:00', '10:45');
  const r = chequearCandidata(marcasDe('11:00', '11:30'), {
    ...base,
    modo: 'reposo',
    citas: [antes],
    traslado: { antesMin: 30, despuesMin: 0 },
  });
  assertEquals(r.ocupacion, 'encima');
  assertEquals(r.solapa, false);
  assertEquals(r.rechazos, ['Laura va o vuelve de una cita a domicilio a esa hora. Tu salón solo deja encajar citas dentro de un reposo.']);
});

Deno.test('domicilio: la vuelta tambien cuenta', () => {
  const fuera = cita('D', '09:00', '09:45', { traslado_despues_min: 20 });
  const r = chequearCandidata(marcasDe('09:50', '10:20'), { ...base, modo: 'nunca', citas: [fuera] });
  assertEquals(r.ocupacion, 'encima');
  assertEquals(r.rechazos.length, 1);
});

Deno.test('domicilio: si tambien choca el trabajo, se dice lo de siempre', () => {
  const fuera = cita('D', '10:15', '11:00', { traslado_antes_min: 30 });
  const r = chequearCandidata(marcasDe('10:00', '10:30'), { ...base, modo: 'siempre', citas: [fuera] });
  assertEquals(r.avisos, ['Laura ya tiene otra clienta a esa hora.']);
});

Deno.test('domicilio: una ausencia en mitad del trayecto tambien se avisa', () => {
  const r = chequearCandidata(marcasDe('11:00', '11:30'), {
    ...base,
    modo: 'reposo',
    bloqueos: [{ profesional_id: 'P1', inicio: iso('10:30'), fin: iso('10:50'), tipo: 'reunion' }],
    citas: [],
    traslado: { antesMin: 30, despuesMin: 0 },
  });
  assertEquals(r.avisos, ['Laura tiene una ausencia a esa hora: Reunión.']);
});
