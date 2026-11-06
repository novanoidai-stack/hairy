// Ejecutar:  deno test --allow-read --sloppy-imports --no-check lib/equipo/
import { assertEquals } from 'jsr:@std/assert@0.224.0';
import { aFecha, celdasDeMes, deFecha, diaProfesional, diaSalon, diasEntre, lunesDe, profesionalASalon, salonAProfesional, semanaDe, sumarDias, textoDiaDesde, textoRango } from './fechas.ts';
import { agruparAusencias, chocaConAlguno, diasDeRepeticion, errorDeHoras, motivoLimpio, planBorrarUna, rangosDeAusencia, textoRepeticion, type FilaBloqueo } from './ausencias.ts';
import { avisosDeHorario, estadoDelDia, horaCorta, restarTramos, semanaDelEquipo, textoEstado, textoParciales, tramosEnFrase, type FilaHorario, type FilaSalon } from './turnos.ts';
import { errorDeJornada, idsDeDias, jornadaDeFilas, jornadaDelSalon, planDeJornada } from './horarioSemanal.ts';
import { horasDisponibles, numerosDelMes, traerTodo, ocupacion, parsearVentanas, ventanasDeCita } from './numeros.ts';

// Semana del lunes 2 al domingo 8 de noviembre de 2026. Local, como en el salon.
const VIE = '2026-11-06';
const SAB = '2026-11-07';
const DOM = '2026-11-08';
const iso = (f: string, h: string) => deFecha(f, h).toISOString();

// Datos reales de la demo: el salon va de lunes (0) a sabado (5) y cierra el domingo (6).
const SALON: FilaSalon[] = [0, 1, 2, 3].map((d) => ({ dia_semana: d, abierto: true, apertura: '09:00', cierre: '20:00', pausa_inicio: '14:00', pausa_fin: '15:00' }))
  .concat([
    { dia_semana: 4, abierto: true, apertura: '09:00', cierre: '20:30', pausa_inicio: '14:00', pausa_fin: '15:00' },
    { dia_semana: 5, abierto: true, apertura: '09:00', cierre: '14:30', pausa_inicio: null as unknown as string, pausa_fin: null as unknown as string },
    { dia_semana: 6, abierto: false, apertura: null as unknown as string, cierre: null as unknown as string, pausa_inicio: null as unknown as string, pausa_fin: null as unknown as string },
  ]);

function partido(p: string, dia: number, finTarde = '20:00'): FilaHorario[] {
  return [
    { id: `${p}-${dia}-1`, profesional_id: p, dia_semana: dia, turno: 1, hora_inicio: '09:00:00', hora_fin: '14:00:00' },
    { id: `${p}-${dia}-2`, profesional_id: p, dia_semana: dia, turno: 2, hora_inicio: '15:00:00', hora_fin: `${finTarde}:00` },
  ];
}
// Horario real de la demo: lunes a jueves, viernes hasta las 20:30 y sabado por la manana.
const MARIA: FilaHorario[] = [
  ...[1, 2, 3, 4].flatMap((d) => partido('m', d)),
  ...partido('m', 5, '20:30'),
  { id: 'm-6-1', profesional_id: 'm', dia_semana: 6, turno: 1, hora_inicio: '09:00:00', hora_fin: '14:30:00' },
];
const persona = { id: 'm', activo: true };
const datos = (bloqueos: FilaBloqueo[] = [], cierres: Array<{ fecha: string; motivo?: string }> = []) => ({ horarios: MARIA, bloqueos, cierres, salon: SALON });
const dia = (id: string, tipo: string, f: string, extra: Partial<FilaBloqueo> = {}): FilaBloqueo =>
  ({ id, profesional_id: 'm', tipo, inicio: iso(f, '00:00'), fin: iso(f, '23:59'), ...extra });

Deno.test('fechas: el convenio de cada tabla, comprobado contra el calendario', () => {
  assertEquals(diaProfesional(DOM), 0);
  assertEquals(diaSalon(DOM), 6);
  assertEquals(diaProfesional(SAB), 6);
  assertEquals(diaSalon(SAB), 5);
  assertEquals(diaSalon('2026-11-02'), 0);
  for (let d = 0; d < 7; d += 1) assertEquals(profesionalASalon(salonAProfesional(d)), d);
});

Deno.test('fechas: sumar dias cruzando el cambio de hora y el fin de mes', () => {
  assertEquals(sumarDias('2026-03-28', 1), '2026-03-29');
  assertEquals(sumarDias('2026-03-29', 1), '2026-03-30');
  assertEquals(sumarDias('2026-10-24', 2), '2026-10-26');
  assertEquals(sumarDias('2026-12-31', 1), '2027-01-01');
  assertEquals(diasEntre('2026-03-28', '2026-03-30'), 2);
  assertEquals(lunesDe(DOM), '2026-11-02');
  assertEquals(semanaDe(VIE)[6], DOM);
  assertEquals(aFecha(new Date(2026, 10, 1)), '2026-11-01');
});

Deno.test('fechas: rejilla de mes de lunes a domingo', () => {
  const celdas = celdasDeMes('2026-11-15');
  assertEquals(celdas.length % 7, 0);
  assertEquals(celdas.slice(0, 7).filter(Boolean), ['2026-11-01']);
  assertEquals(celdas[6], '2026-11-01');
});

Deno.test('fechas: se dice lo minimo que se entiende', () => {
  assertEquals(textoDiaDesde('2026-11-12', VIE), '12');
  assertEquals(textoDiaDesde('2026-12-03', VIE), '3 de diciembre');
  assertEquals(textoDiaDesde('2027-01-03', VIE), '3 de enero de 2027');
  assertEquals(textoRango('2026-11-02', '2026-11-08'), 'Del 2 al 8 de noviembre');
  assertEquals(textoRango('2026-11-30', '2026-12-06'), 'Del 30 de noviembre al 6 de diciembre');
});

Deno.test('salon: el sabado abre y el domingo cierra, sin correrse un dia', () => {
  // Con los indices cruzados, la pantalla decia "Sabado: el salon esta cerrado" y marcaba la tarde
  // del viernes como fuera de 09:00-14:30. Es el caso exacto de la demo.
  assertEquals(avisosDeHorario(MARIA, 'm', SALON), []);
});

Deno.test('salon: avisa si trabaja un dia cerrado o se sale de la apertura', () => {
  const extra: FilaHorario[] = [
    ...MARIA,
    { id: 'x', profesional_id: 'm', dia_semana: 0, turno: 1, hora_inicio: '10:00', hora_fin: '12:00' },
  ].map((h) => (h.dia_semana === 6 ? { ...h, hora_fin: '16:00' } : h));
  const avisos = avisosDeHorario(extra, 'm', SALON);
  assertEquals(avisos.map((a) => [a.nombre, a.choque.tipo]), [['Sábado', 'fuera'], ['Domingo', 'cerrado']]);
});

Deno.test('estado: trabaja, con su partido en frase', () => {
  const e = estadoDelDia(persona, VIE, datos());
  assertEquals(e.clase, 'trabaja');
  assertEquals(textoEstado(e, VIE), 'De 9 a 14 y de 15 a 20:30');
  assertEquals(horaCorta(870), '14:30');
  assertEquals(tramosEnFrase([{ ini: 540, fin: 1080 }]), 'de 9 a 18');
});

Deno.test('estado: libra el dia que no tiene franjas, y sin franjas en toda la semana es sin horario', () => {
  assertEquals(estadoDelDia(persona, DOM, datos()).clase, 'libra');
  assertEquals(estadoDelDia({ id: 'nadie', activo: true }, VIE, datos()).clase, 'sin_horario');
  assertEquals(estadoDelDia({ id: 'm', activo: false }, VIE, datos()).clase, 'inactiva');
});

Deno.test('estado: un cierre del salon manda sobre todo', () => {
  const e = estadoDelDia(persona, VIE, datos([], [{ fecha: VIE, motivo: 'Festivo' }]));
  assertEquals(e, { clase: 'cerrado', motivo: 'Festivo' });
  assertEquals(textoEstado(e, VIE), 'Salón cerrado: Festivo');
});

Deno.test('ausencia: vacaciones hasta el ultimo dia, saltando el domingo que libra', () => {
  // Una fila por dia, que es como se guardan, de viernes a martes con el domingo sin bloquear.
  const b = ['2026-11-06', '2026-11-07', '2026-11-09', '2026-11-10'].map((f, i) => dia(`b${i}`, 'vacaciones', f));
  const e = estadoDelDia(persona, VIE, datos(b));
  assertEquals(e.clase, 'ausente');
  assertEquals(textoEstado(e, VIE), 'Vacaciones hasta el 10');
});

Deno.test('ausencia: un solo bloqueo de varios dias se lee igual', () => {
  const b: FilaBloqueo = { id: 'r', profesional_id: 'm', tipo: 'baja', inicio: iso(VIE, '00:00'), fin: iso('2026-12-03', '23:59') };
  assertEquals(textoEstado(estadoDelDia(persona, VIE, datos([b])), VIE), 'Baja hasta el 3 de diciembre');
});

Deno.test('ausencia: que acaba hoy no dice hasta', () => {
  assertEquals(textoEstado(estadoDelDia(persona, VIE, datos([dia('a', 'formacion', VIE)])), VIE), 'Formación');
});

Deno.test('ausencia: cubrir solo el horario de trabajo tambien es faltar el dia entero', () => {
  const b = dia('a', 'baja', VIE, { inicio: iso(VIE, '09:00'), fin: iso(VIE, '20:30') });
  assertEquals(estadoDelDia(persona, VIE, datos([b])).clase, 'ausente');
});

Deno.test('ausencia: parcial, sigue trabajando el resto y se dice que falta', () => {
  const b = dia('a', 'reunion', VIE, { inicio: iso(VIE, '10:00'), fin: iso(VIE, '12:00') });
  const e = estadoDelDia(persona, VIE, datos([b]));
  if (e.clase !== 'trabaja') throw new Error('deberia trabajar');
  assertEquals(textoEstado(e, VIE), 'De 9 a 10, de 12 a 14 y de 15 a 20:30');
  assertEquals(textoParciales(e.parciales), 'Reunión 10–12');
});

Deno.test('ausencia: pedida y sin aprobar no la saca del dia', () => {
  const b = dia('a', 'vacaciones', VIE, { motivo: '[PENDIENTE] Vacaciones - boda' });
  const e = estadoDelDia(persona, VIE, datos([b]));
  if (e.clase !== 'trabaja') throw new Error('deberia trabajar');
  assertEquals(textoParciales(e.parciales), 'Ha pedido vacaciones');
  assertEquals(motivoLimpio(b), 'Vacaciones - boda');
});

Deno.test('ausencia: las de Mi jornada vienen corridas por el huso y no pisan el dia siguiente', () => {
  // inicio/fin sin zona: Postgres los guarda en UTC y llegan una o dos horas tarde.
  const b: FilaBloqueo = { id: 'a', profesional_id: 'm', tipo: 'vacaciones', inicio: '2026-11-05T00:00:00Z', fin: '2026-11-05T23:59:59Z' };
  assertEquals(estadoDelDia(persona, VIE, datos([b])).clase, 'trabaja');
});

Deno.test('ausencia: el portal retiene huecos con reserva_temporal y no es una ausencia', () => {
  assertEquals(estadoDelDia(persona, VIE, datos([dia('a', 'reserva_temporal', VIE)])).clase, 'trabaja');
});

Deno.test('ausencia: en su dia libre solo cuenta si es de dia entero', () => {
  assertEquals(estadoDelDia(persona, DOM, datos([dia('a', 'vacaciones', DOM)])).clase, 'ausente');
  const corta = dia('b', 'otro', DOM, { inicio: iso(DOM, '10:00'), fin: iso(DOM, '11:00') });
  assertEquals(estadoDelDia(persona, DOM, datos([corta])).clase, 'libra');
});

Deno.test('tramos: restar parte el turno por donde toca', () => {
  assertEquals(restarTramos([{ ini: 540, fin: 840 }], [{ ini: 600, fin: 660 }]), [{ ini: 540, fin: 600 }, { ini: 660, fin: 840 }]);
  assertEquals(restarTramos([{ ini: 540, fin: 840 }], [{ ini: 0, fin: 1440 }]), []);
});

Deno.test('semana: cuenta quien trabaja cada dia y las horas de cada persona', () => {
  const dias = semanaDe(VIE);
  const { filas, columnas } = semanaDelEquipo([persona], dias, datos([dia('a', 'vacaciones', '2026-11-03')], [{ fecha: '2026-11-04', motivo: 'Festivo' }]));
  assertEquals(columnas.map((c) => c.trabajan), [1, 0, 0, 1, 1, 1, 0]);
  assertEquals(columnas[1].fuera, 1);
  assertEquals(columnas[2].esFestivo, true);
  assertEquals(columnas[6].abierto, false);
  // Lunes 10 h + jueves 10 h + viernes 10,5 h + sabado 5,5 h.
  assertEquals(filas[0].minutos, (10 + 10 + 10.5 + 5.5) * 60);
});

Deno.test('repeticion: semanal cae solo en los dias elegidos', () => {
  assertEquals(diasDeRepeticion({ frecuencia: 'semanal', diasSemana: [1], diaMes: 1, desde: '2026-11-04', hasta: '2026-11-17' }), ['2026-11-09', '2026-11-16']);
});

Deno.test('repeticion: cada dos semanas se cuenta por semana de calendario, tambien en el cambio de hora', () => {
  assertEquals(
    diasDeRepeticion({ frecuencia: 'bisemanal', diasSemana: [1], diaMes: 1, desde: '2026-03-16', hasta: '2026-04-14' }),
    ['2026-03-16', '2026-03-30', '2026-04-13'],
  );
});

Deno.test('repeticion: mensual y sin dias que encajen', () => {
  assertEquals(diasDeRepeticion({ frecuencia: 'mensual', diasSemana: [], diaMes: 31, desde: '2026-11-01', hasta: '2027-01-31' }), ['2026-12-31', '2027-01-31']);
  assertEquals(diasDeRepeticion({ frecuencia: 'semanal', diasSemana: [1], diaMes: 1, desde: '2026-11-03', hasta: '2026-11-05' }), []);
  assertEquals(textoRepeticion('{"frecuencia":"semanal","dias_semana":[1,3]}'), 'Cada semana: lun, mié');
  assertEquals(textoRepeticion('{"frecuencia":"mensual","dia_mes":5}'), 'Cada mes, el día 5');
  assertEquals(textoRepeticion('roto'), null);
});

Deno.test('rangos: del X al Y es un solo bloqueo; con horas, uno por dia', () => {
  const h = { todoElDia: true, horaInicio: '09:00', horaFin: '18:00' };
  assertEquals(rangosDeAusencia(['2026-11-03', '2026-11-02'], h, true).length, 1);
  assertEquals(rangosDeAusencia(['2026-11-02', '2026-11-03'], { ...h, todoElDia: false }, true).length, 2);
  assertEquals(rangosDeAusencia(['2026-11-02', '2026-11-05'], h, false).length, 2);
  assertEquals(errorDeHoras({ todoElDia: false, horaInicio: '12:00', horaFin: '10:00' }) !== null, true);
});

Deno.test('conflictos: se comparan instantes, no texto', () => {
  const rango = [{ inicio: '2026-11-02T08:00:00.000Z', fin: '2026-11-02T10:00:00.000Z' }];
  assertEquals(chocaConAlguno({ inicio: '2026-11-02T07:00:00+00:00', fin: '2026-11-02T08:00:00+00:00' }, rango), false);
  assertEquals(chocaConAlguno({ inicio: '2026-11-02T09:59:00+00:00', fin: '2026-11-02T10:30:00+00:00' }, rango), true);
});

Deno.test('borrar: quitar la primera de una serie no se lleva las demas', () => {
  const madre = dia('m1', 'descanso', '2026-11-02', { recurrencia: '{"frecuencia":"diaria"}' });
  const h1 = dia('h1', 'descanso', '2026-11-03', { recurrencia_padre_id: 'm1' });
  const h2 = dia('h2', 'descanso', '2026-11-04', { recurrencia_padre_id: 'm1' });
  assertEquals(planBorrarUna(madre, [h2, h1]), { promover: { id: 'h1', recurrencia: '{"frecuencia":"diaria"}' }, reapuntar: ['h2'], borrar: ['m1'] });
  assertEquals(planBorrarUna(h1, []), { promover: null, reapuntar: [], borrar: ['h1'] });
});

Deno.test('lista: dias seguidos del mismo tipo son una linea, y una serie tambien', () => {
  const b = [
    dia('a', 'vacaciones', '2026-11-02'), dia('b', 'vacaciones', '2026-11-03'),
    dia('c', 'baja', '2026-11-04'),
    dia('d', 'vacaciones', '2026-11-09'),
    dia('s1', 'descanso', '2026-11-10', { recurrencia: '{"frecuencia":"semanal","dias_semana":[2]}' }),
    dia('s2', 'descanso', '2026-11-17', { recurrencia_padre_id: 's1' }),
  ];
  const g = agruparAusencias(b);
  assertEquals(g.map((x) => [x.tipo, x.filas.length, x.desde, x.hasta, x.serie]), [
    ['vacaciones', 2, '2026-11-02', '2026-11-03', false],
    ['baja', 1, '2026-11-04', '2026-11-04', false],
    ['vacaciones', 1, '2026-11-09', '2026-11-09', false],
    ['descanso', 2, '2026-11-10', '2026-11-17', true],
  ]);
  assertEquals(g[3].repeticion, 'Cada semana: mar');
});

Deno.test('jornada: orden de entrada, pausa y salida', () => {
  assertEquals(errorDeJornada({ entrada: '09:00', salida: '18:00', pausa: null }), null);
  assertEquals(errorDeJornada({ entrada: '18:00', salida: '09:00', pausa: null }) !== null, true);
  assertEquals(errorDeJornada({ entrada: '09:00', salida: '18:00', pausa: { ini: '19:00', fin: '20:00' } }) !== null, true);
});

Deno.test('jornada: se lee de las filas y un dia vacio arranca con el horario del salon', () => {
  assertEquals(jornadaDeFilas(partido('m', 1)), { entrada: '09:00', salida: '20:00', pausa: { ini: '14:00', fin: '15:00' } });
  assertEquals(jornadaDeFilas([]), null);
  assertEquals(jornadaDelSalon(SALON[0]), { entrada: '09:00', salida: '20:00', pausa: { ini: '14:00', fin: '15:00' } });
  assertEquals(jornadaDelSalon(null).entrada, '09:00');
});

Deno.test('jornada: pasar de partido a seguido quita el segundo turno y nada mas', () => {
  const plan = planDeJornada(MARIA, 'm', [1], { entrada: '10:00', salida: '18:00', pausa: null });
  assertEquals(plan.guardar, [{ profesional_id: 'm', dia_semana: 1, turno: 1, hora_inicio: '10:00', hora_fin: '18:00' }]);
  assertEquals(plan.borrar, ['m-1-2']);
  assertEquals(planDeJornada(MARIA, 'm', [1], { entrada: '09:00', salida: '20:00', pausa: { ini: '14:00', fin: '15:00' } }).borrar, []);
  assertEquals(idsDeDias(MARIA, 'm', [6]), ['m-6-1']);
});

Deno.test('ocupacion: lee el multirange tal como llega de PostgREST', () => {
  const v = parsearVentanas('{["2026-11-02 08:00:00+00","2026-11-02 08:35:00+00"),["2026-11-02 09:00:00+00","2026-11-02 09:20:00+00")}');
  assertEquals(v.length, 2);
  assertEquals((v[0].fin - v[0].ini) / 60000, 35);
  assertEquals(parsearVentanas(null), []);
  assertEquals(parsearVentanas('{}'), []);
});

Deno.test('ocupacion: sin ventanas selladas, el reposo sigue sin contar', () => {
  const c = { inicio: '2026-11-02T10:00:00Z', fin: '2026-11-02T11:00:00Z', fin_activa: '2026-11-02T10:20:00Z', fin_espera: '2026-11-02T10:50:00Z' };
  assertEquals(ventanasDeCita(c).reduce((s, i) => s + (i.fin - i.ini), 0) / 60000, 30);
});

const LUNES = '2026-11-02';
const cita = (h1: string, h2: string, estado = 'completada') => ({ inicio: iso(LUNES, h1), fin: iso(LUNES, h2), estado });

Deno.test('ocupacion: minutos con cita entre minutos de su horario, no su parte del salon', () => {
  const r = ocupacion({ profesionalId: 'm', desde: deFecha(LUNES), hasta: deFecha(LUNES, '23:59'), horarios: MARIA, bloqueos: [], cierres: [], citas: [cita('09:00', '11:30')] });
  assertEquals(r, { minutosCita: 150, minutosHorario: 600, pct: 25 });
});

Deno.test('ocupacion: dos citas solapadas no cuentan doble y lo de fuera de turno no cuenta', () => {
  const r = ocupacion({
    profesionalId: 'm', desde: deFecha(LUNES), hasta: deFecha(LUNES, '23:59'), horarios: MARIA, bloqueos: [], cierres: [],
    citas: [cita('09:00', '10:00'), cita('09:30', '10:30'), cita('14:00', '15:00')],
  });
  assertEquals(r.minutosCita, 90);
});

Deno.test('ocupacion: las canceladas y los no vino no ocupan', () => {
  const r = ocupacion({
    profesionalId: 'm', desde: deFecha(LUNES), hasta: deFecha(LUNES, '23:59'), horarios: MARIA, bloqueos: [], cierres: [],
    citas: [cita('09:00', '10:00', 'cancelada'), cita('10:00', '11:00', 'no_presentada')],
  });
  assertEquals(r.pct, 0);
});

Deno.test('ocupacion: del horario se restan ausencias y cierres, y solo cuenta lo transcurrido', () => {
  const base = { profesionalId: 'm', horarios: MARIA, cierres: [] as Array<{ fecha: string }>, citas: [] };
  const conReunion = horasDisponibles({ ...base, desde: deFecha(LUNES), hasta: deFecha(LUNES, '23:59'), bloqueos: [dia('a', 'reunion', LUNES, { inicio: iso(LUNES, '09:00'), fin: iso(LUNES, '10:00') })] });
  assertEquals(conReunion.reduce((s, i) => s + (i.fin - i.ini), 0) / 60000, 540);
  assertEquals(ocupacion({ ...base, desde: deFecha(LUNES), hasta: deFecha(LUNES, '23:59'), bloqueos: [], cierres: [{ fecha: LUNES }] }).pct, null);
  // A las 12:00 van 3 horas de jornada, no diez.
  assertEquals(ocupacion({ ...base, desde: deFecha(LUNES), hasta: deFecha(LUNES, '12:00'), bloqueos: [] }).minutosHorario, 180);
});

Deno.test('ocupacion: sin horario no hay porcentaje que inventar', () => {
  assertEquals(ocupacion({ profesionalId: 'x', desde: deFecha(LUNES), hasta: deFecha(LUNES, '23:59'), horarios: MARIA, bloqueos: [], cierres: [], citas: [] }).pct, null);
});

Deno.test('numeros: el ticket medio es por cobro y lo previsto no se mezcla con lo cobrado', () => {
  const ahora = deFecha(LUNES, '12:00');
  const n = numerosDelMes({
    ahora,
    citas: [
      { inicio: iso(LUNES, '09:00'), fin: iso(LUNES, '10:00'), estado: 'completada', cliente_id: 'a', servicio_id: 's' },
      { inicio: iso(LUNES, '10:00'), fin: iso(LUNES, '11:00'), estado: 'no_presentada', cliente_id: 'b', servicio_id: 's' },
      { inicio: iso(LUNES, '17:00'), fin: iso(LUNES, '18:00'), estado: 'confirmada', cliente_id: 'c', servicio_id: 's' },
      { inicio: iso(LUNES, '18:00'), fin: iso(LUNES, '19:00'), estado: 'confirmada', cliente_id: 'c', servicio_id: 's' },
    ],
    cobros: [{ total_cents: 5500, propina_cents: 500, estado: 'completado' }],
    precioCents: () => 3000,
  });
  assertEquals(n.citasHechas, 1);
  assertEquals(n.citasPorVenir, 2);
  assertEquals(n.noVinieron, 1);
  assertEquals(n.clientas, 1);
  assertEquals(n.cobradoCents, 5000);
  assertEquals(n.propinasCents, 500);
  assertEquals(n.ticketMedioCents, 5000);
  assertEquals(n.previstoCents, 6000);
});

Deno.test('traerTodo: pide paginas hasta que una viene corta, porque PostgREST corta en 1000', async () => {
  const pedidas: number[] = [];
  const filas = await traerTodo<number>((desde, hasta) => {
    pedidas.push(desde);
    const total = 2500;
    const n = Math.max(0, Math.min(hasta + 1, total) - desde);
    return Promise.resolve({ data: Array.from({ length: n }, (_, i) => desde + i), error: null });
  });
  assertEquals(filas.length, 2500);
  assertEquals(pedidas, [0, 1000, 2000]);
});

Deno.test('numeros: sin cobros, lo cobrado es cero aunque haya citas', () => {
  const n = numerosDelMes({ ahora: deFecha(LUNES, '12:00'), citas: [{ inicio: iso(LUNES, '09:00'), fin: iso(LUNES, '10:00'), estado: 'completada', servicio_id: 's' }], cobros: [], precioCents: () => 3000 });
  assertEquals(n.cobradoCents, 0);
  assertEquals(n.ticketMedioCents, 0);
});
