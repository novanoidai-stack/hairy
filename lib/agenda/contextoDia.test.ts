import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { contextoDelDia, diaPlegado, rangoComun } from './contextoDia.ts';
import { decidirSuelta } from './soltar.ts';
import { cita, DIA, tinte } from './fixturesAgenda.ts';

// negocio_horarios: 0 es lunes. horarios_profesional: 0 es domingo.
const horarios = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dia_semana: d, abierto: d !== 6, apertura: '09:00:00', cierre: '20:00:00' }));
const entrada = (extra: any = {}) => ({ citas: [], horarios, horariosProf: [], cierres: [], bloqueos: [], ...extra });
const otroDia = (n: number) => new Date(DIA.getFullYear(), DIA.getMonth(), DIA.getDate() + n);

Deno.test('solo entran las citas de ese dia', () => {
  const x = contextoDelDia(DIA, entrada({ citas: [cita('a', '10:00', '11:00')] }));
  assertEquals(x.citasDia.length, 1);
  assertEquals(contextoDelDia(otroDia(1), entrada({ citas: [cita('a', '10:00', '11:00')] })).citasDia.length, 0);
});

Deno.test('apertura y cierre son los del horario del salon', () => {
  const x = contextoDelDia(DIA, entrada());
  assertEquals(new Date(x.aperturaMs).getHours(), 9);
  assertEquals(new Date(x.cierreMs).getHours(), 20);
  assertEquals([x.rango.iniMin, x.rango.finMin], [540, 1200]);
});

Deno.test('un rango fijo manda sobre el del dia', () => {
  const x = contextoDelDia(DIA, entrada(), { iniMin: 480, finMin: 1320 });
  assertEquals([x.rango.iniMin, x.rango.finMin], [480, 1320]);
  // El cierre real no cambia: se pinta mas dia, pero el salon cierra a la misma hora.
  assertEquals(new Date(x.cierreMs).getHours(), 20);
});

Deno.test('las franjas salen del rango y se calculan una vez', () => {
  const x = contextoDelDia(DIA, entrada());
  // Dos llamadas, la misma referencia: es lo que prueba que no se recalcula.
  const primera = x.franjasDe('p1');
  const segunda = x.franjasDe('p1');
  assertEquals(primera === segunda, true);
});

Deno.test('un festivo cierra el dia', () => {
  const fecha = `${DIA.getFullYear()}-${String(DIA.getMonth() + 1).padStart(2, '0')}-${String(DIA.getDate()).padStart(2, '0')}`;
  assertEquals(contextoDelDia(DIA, entrada({ cierres: [{ fecha, motivo: 'Fiesta' }] })).cerrado, true);
});

Deno.test('rango comun: abarca todos los dias que trabajan', () => {
  const r = rangoComun([
    { cerrado: false, citasDia: [], rango: { iniMin: 540, finMin: 840 } },
    { cerrado: false, citasDia: [], rango: { iniMin: 600, finMin: 1200 } },
  ]);
  assertEquals(r, { iniMin: 540, finMin: 1200 });
});

Deno.test('rango comun: un dia cerrado no estira la semana', () => {
  const r = rangoComun([
    { cerrado: false, citasDia: [], rango: { iniMin: 540, finMin: 1200 } },
    { cerrado: true, citasDia: [], rango: { iniMin: 0, finMin: 1440 } },
  ]);
  assertEquals(r, { iniMin: 540, finMin: 1200 });
});

Deno.test('rango comun: un dia cerrado con citas si cuenta, no se pueden esconder', () => {
  const r = rangoComun([
    { cerrado: false, citasDia: [], rango: { iniMin: 540, finMin: 1200 } },
    { cerrado: true, citasDia: [{}], rango: { iniMin: 480, finMin: 1200 } },
  ]);
  assertEquals(r.iniMin, 480);
});

Deno.test('rango comun: toda la semana cerrada no revienta', () => {
  assertEquals(rangoComun([{ cerrado: true, citasDia: [], rango: { iniMin: 540, finMin: 1200 } }]), { iniMin: 540, finMin: 1200 });
});

Deno.test('dia plegado: cerrado y sin nada vivo', () => {
  assertEquals(diaPlegado({ cerrado: true, citasDia: [] }), true);
  assertEquals(diaPlegado({ cerrado: true, citasDia: [{ estado: 'cancelada' }] }), true);
  assertEquals(diaPlegado({ cerrado: true, citasDia: [{ estado: 'confirmada' }] }), false);
  assertEquals(diaPlegado({ cerrado: false, citasDia: [] }), false);
});

// Lo que antes se saltaba: mover a otro dia no pasaba por la decision de soltar.
const DIA_MS = 86400000;
const manana = (c: any) => {
  const mas = (t: string | null) => (t ? new Date(new Date(t).getTime() + DIA_MS).toISOString() : t);
  return {
    ...c,
    inicio: mas(c.inicio),
    fin: mas(c.fin),
    fin_activa: mas(c.fin_activa),
    fin_espera: mas(c.fin_espera),
    cita_fases: (c.cita_fases ?? []).map((f: any) => ({ ...f, inicio: mas(f.inicio), fin: mas(f.fin) })),
  };
};

function soltarManana(hora: string, solapamiento: any, otras: any[]) {
  const movida = cita('m', '10:00', '10:30');
  const x = contextoDelDia(otroDia(1), entrada({ citas: [movida, ...otras] }));
  return decidirSuelta({
    cita: movida,
    profesionalId: 'p1',
    inicioMs: new Date(manana(cita('z', hora, hora)).inicio).getTime(),
    dia: x.dia,
    citas: x.citasDia,
    franjas: x.franjasDe('p1'),
    aperturaMs: x.aperturaMs,
    cierreMs: x.cierreMs,
    solapamiento,
  });
}

Deno.test('mover a otro dia: libre, sin mas', () => {
  assertEquals(soltarManana('12:00', 'reposo', []).tipo, 'ok');
});

Deno.test('mover a otro dia: cuentan las citas de ese dia, no las del dia de origen', () => {
  const hoy = cita('o', '12:00', '13:00');
  assertEquals(soltarManana('12:00', 'nunca', [hoy]).tipo, 'ok');
  assertEquals(soltarManana('12:00', 'nunca', [manana(hoy)]).tipo !== 'ok', true);
});

Deno.test('mover a otro dia: el reposo de ese dia se respeta segun solapamiento', () => {
  const host = manana(tinte('h', '11:00', '11:30', '12:30', '13:00'));
  assertEquals(soltarManana('11:40', 'reposo', [host]).tipo, 'ok');
  assertEquals(soltarManana('11:40', 'nunca', [host]).tipo !== 'ok', true);
});
