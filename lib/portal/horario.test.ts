// Ejecutar: deno test --no-check --sloppy-imports lib/portal/horario.test.ts
import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { cierresSeguidos, diaSemana, estadoLocal, horaDe, tramosDe, type Apertura } from './horario.ts';

const dia = (n: number, apertura: string | null, cierre: string | null, pausa: [string, string] | null = null) => ({
  dia: n, abierto: !!apertura, apertura, cierre, pausa_inicio: pausa?.[0] ?? null, pausa_fin: pausa?.[1] ?? null,
});

// L-V de 10 a 21, sabado de 10 a 14, domingo cerrado. Las horas llegan con segundos o sin ellos.
const SEGUIDO: Apertura = {
  zona: 'Europe/Madrid', cierres: [],
  horario: [0, 1, 2, 3, 4].map((n) => dia(n, '10:00:00', '21:00:00')).concat(dia(5, '10:00:00', '14:00:00'), dia(6, null, null)),
};
// L-V con parada a comer.
const PARTIDO: Apertura = {
  zona: 'Europe/Madrid', cierres: [],
  horario: [0, 1, 2, 3, 4].map((n) => dia(n, '09:00', '20:00', ['14:00', '15:00'])).concat(dia(5, null, null), dia(6, null, null)),
};
const a = (iso: string) => new Date(iso);

Deno.test('horario: el dia de la semana empieza en lunes', () => {
  assertEquals(diaSemana('2026-12-21'), 0);
  assertEquals(diaSemana('2026-12-27'), 6);
  assertEquals(diaSemana('2028-02-29'), 1);
});

Deno.test('horario: las horas se escriben como en la puerta', () => {
  assertEquals([600, 570, 0, 1440, 1530].map(horaDe), ['10:00', '9:30', '0:00', '0:00', '1:30']);
});

Deno.test('horario: abierto hasta la hora de cerrar, y a esa hora ya no', () => {
  // 22 de diciembre, martes. En invierno Madrid va una hora por delante de UTC.
  assertEquals(estadoLocal(SEGUIDO, a('2026-12-22T09:00:00Z')), { abierto: true, hasta: '21:00' });
  assertEquals(estadoLocal(SEGUIDO, a('2026-12-22T19:59:59Z')), { abierto: true, hasta: '21:00' });
  assertEquals(estadoLocal(SEGUIDO, a('2026-12-22T20:00:00Z')), { abierto: false, abre: { clave: '2026-12-23', hora: '10:00' } });
});

Deno.test('horario: antes de abrir, abre hoy mismo', () => {
  assertEquals(estadoLocal(SEGUIDO, a('2026-12-22T08:59:59Z')), { abierto: false, abre: { clave: '2026-12-22', hora: '10:00' } });
});

Deno.test('horario: el sabado por la tarde salta el domingo', () => {
  assertEquals(estadoLocal(SEGUIDO, a('2026-12-26T13:00:00Z')), { abierto: false, abre: { clave: '2026-12-28', hora: '10:00' } });
});

Deno.test('horario: la pausa cierra a mediodia y vuelve por la tarde', () => {
  assertEquals(estadoLocal(PARTIDO, a('2026-12-22T10:00:00Z')), { abierto: true, hasta: '14:00' });
  assertEquals(estadoLocal(PARTIDO, a('2026-12-22T13:00:00Z')), { abierto: false, abre: { clave: '2026-12-22', hora: '15:00' } });
  assertEquals(estadoLocal(PARTIDO, a('2026-12-22T14:00:00Z')), { abierto: true, hasta: '20:00' });
});

Deno.test('horario: una pausa mal puesta no parte el dia', () => {
  const base = { dia: 0, abierto: true, apertura: '09:00', cierre: '20:00' };
  for (const [pausa_inicio, pausa_fin] of [['15:00', '14:00'], ['08:00', '10:00'], ['14:00', null], ['19:00', '20:00'], [null, null]]) {
    assertEquals(tramosDe({ ...base, pausa_inicio, pausa_fin }), [{ abre: 540, cierra: 1200 }]);
  }
});

Deno.test('horario: un festivo no abre, y el siguiente dia que abre puede ser otro ano', () => {
  const h = { ...SEGUIDO, cierres: ['2026-12-25', '2026-12-31', '2027-01-01', '2027-01-02'] };
  assertEquals(estadoLocal(h, a('2026-12-25T11:00:00Z')), { abierto: false, abre: { clave: '2026-12-26', hora: '10:00' } });
  assertEquals(estadoLocal(h, a('2026-12-30T21:00:00Z')), { abierto: false, abre: { clave: '2027-01-04', hora: '10:00' } });
});

Deno.test('horario: el dia que cambia la hora se cuenta con el reloj de la puerta', () => {
  const domingos = { ...SEGUIDO, horario: [dia(5, '10:00', '14:00'), dia(6, '10:00', '14:00')] };
  // 28 de marzo de 2027: a las 2:00 pasan a ser las 3:00. Las 10:00 son las 8:00 UTC, no las 9:00.
  assertEquals(estadoLocal(domingos, a('2027-03-28T07:59:00Z')), { abierto: false, abre: { clave: '2027-03-28', hora: '10:00' } });
  assertEquals(estadoLocal(domingos, a('2027-03-28T08:00:00Z')), { abierto: true, hasta: '14:00' });
  assertEquals(estadoLocal(domingos, a('2027-03-28T12:00:00Z'))?.abierto, false);
  // 31 de octubre de 2027: a las 3:00 vuelven a ser las 2:00. Las 10:00 son otra vez las 9:00 UTC.
  assertEquals(estadoLocal(domingos, a('2027-10-31T08:30:00Z'))?.abierto, false);
  assertEquals(estadoLocal(domingos, a('2027-10-31T09:00:00Z')), { abierto: true, hasta: '14:00' });
  // La noche del cambio, «manana» sigue siendo el dia siguiente.
  assertEquals(estadoLocal(domingos, a('2027-03-27T22:30:00Z')), { abierto: false, abre: { clave: '2027-03-28', hora: '10:00' } });
});

Deno.test('horario: pasada la medianoche del local ya es otro dia, aunque en UTC no lo sea', () => {
  // 23:30 UTC del martes son las 0:30 del miercoles en Madrid.
  assertEquals(estadoLocal(SEGUIDO, a('2026-12-22T23:30:00Z')), { abierto: false, abre: { clave: '2026-12-23', hora: '10:00' } });
});

Deno.test('horario: manda la zona del local', () => {
  const canarias = { ...SEGUIDO, zona: 'Atlantic/Canary' };
  assertEquals(estadoLocal(SEGUIDO, a('2026-12-22T09:30:00Z'))?.abierto, true);
  assertEquals(estadoLocal(canarias, a('2026-12-22T09:30:00Z')), { abierto: false, abre: { clave: '2026-12-22', hora: '10:00' } });
});

Deno.test('horario: quien cierra de madrugada sigue abierto a la una', () => {
  const noche: Apertura = { zona: 'Europe/Madrid', cierres: [], horario: [dia(4, '18:00', '02:00'), dia(5, '18:00', '00:00')] };
  // Viernes 25: abre a las 18:00 y cierra el sabado a las 2:00.
  assertEquals(estadoLocal(noche, a('2026-12-25T22:00:00Z')), { abierto: true, hasta: '2:00' });
  assertEquals(estadoLocal(noche, a('2026-12-26T00:30:00Z')), { abierto: true, hasta: '2:00' });
  assertEquals(estadoLocal(noche, a('2026-12-26T01:00:00Z')), { abierto: false, abre: { clave: '2026-12-26', hora: '18:00' } });
  // Sabado: cierra a medianoche en punto.
  assertEquals(estadoLocal(noche, a('2026-12-26T22:59:00Z')), { abierto: true, hasta: '0:00' });
  assertEquals(estadoLocal(noche, a('2026-12-26T23:00:00Z'))?.abierto, false);
  // Si el viernes es festivo, de madrugada tampoco hay nadie.
  assertEquals(estadoLocal({ ...noche, cierres: ['2026-12-25'] }, a('2026-12-26T00:30:00Z'))?.abierto, false);
});

Deno.test('horario: sin horario no se dice nada, y cerrado dos meses no promete fecha', () => {
  assertEquals(estadoLocal({ ...SEGUIDO, horario: [] }, a('2026-12-22T09:00:00Z')), null);
  assertEquals(estadoLocal({ ...SEGUIDO, horario: [dia(0, null, null)] }, a('2026-12-22T09:00:00Z')), null);
  const soloLunes: Apertura = { zona: 'Europe/Madrid', horario: [dia(0, '10:00', '20:00')], cierres: [] };
  for (let d = Date.UTC(2026, 11, 21); d < Date.UTC(2027, 2, 15); d += 86400000) soloLunes.cierres.push(new Date(d).toISOString().slice(0, 10));
  assertEquals(estadoLocal(soloLunes, a('2026-12-22T09:00:00Z')), { abierto: false, abre: null });
});

Deno.test('horario: los cierres seguidos se cuentan juntos', () => {
  const con = (cierres: string[], desde = '2026-12-22') => cierresSeguidos({ ...SEGUIDO, cierres }, desde);
  assertEquals(con(['2027-01-06', '2026-12-25', '2027-01-01']), [['2026-12-25', '2026-12-25'], ['2027-01-01', '2027-01-01'], ['2027-01-06', '2027-01-06']]);
  // Vacaciones: el domingo de en medio no las parte, venga en la lista o no.
  const vacaciones = ['2027-01-07', '2027-01-08', '2027-01-09', '2027-01-11', '2027-01-12'];
  assertEquals(con(vacaciones), [['2027-01-07', '2027-01-12']]);
  assertEquals(con([...vacaciones, '2027-01-10']), [['2027-01-07', '2027-01-12']]);
  // Lo pasado no se cuenta, ni un festivo que cae en el dia que ya cierra.
  assertEquals(con(['2026-12-08', '2026-12-27']), []);
});
