import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  encajeEnReposo,
  horaLibreMasCercana,
  horasDisponibles,
  horasSugeridas,
  type EntradaHoras,
} from './disponibilidad.ts';
import type { CitaDia } from './reglasCita.ts';

const DIA = new Date('2026-11-06T12:00:00');
const iso = (h: string) => new Date(`2026-11-06T${h}:00`).toISOString();

function cita(id: string, ini: string, fin: string, extra: Partial<CitaDia> = {}): CitaDia {
  return { id, inicio: iso(ini), fin: iso(fin), profesional_id: 'P1', estado: 'confirmada', ...extra };
}

function entrada(p: Partial<EntradaHoras> = {}): EntradaHoras {
  return {
    dia: DIA,
    profesionalId: 'P1',
    franjas: [{ hora_inicio: '09:00', hora_fin: '11:00' }],
    ventanaSalon: { hora_inicio: '09:00', hora_fin: '20:00' },
    tiempos: { activo: 30, espera: 0, activo2: 0 },
    citas: [],
    bloqueos: [],
    ...p,
  };
}

const soloHoras = (e: EntradaHoras) => horasDisponibles(e).horas.map((h) => h.hora);

Deno.test('ofrece solo donde la cita cabe entera en el turno', () => {
  assertEquals(soloHoras(entrada()), [
    '09:00', '09:15', '09:30', '09:45', '10:00', '10:15', '10:30',
  ]);
});

Deno.test('un turno partido ofrece los dos tramos y nada entre medias', () => {
  const horas = soloHoras(entrada({
    franjas: [
      { hora_inicio: '09:00', hora_fin: '09:30' },
      { hora_inicio: '16:00', hora_fin: '16:30' },
    ],
  }));
  assertEquals(horas, ['09:00', '16:00']);
});

Deno.test('sin turno ese dia se cae a la ventana del salon y se dice', () => {
  const r = horasDisponibles(entrada({ franjas: [] }));
  assertEquals(r.sinTurno, true);
  assertEquals(r.horas[0].hora, '09:00');
});

Deno.test('si no cabe en ningun turno no se inventa nada', () => {
  const r = horasDisponibles(entrada({ tiempos: { activo: 180, espera: 0, activo2: 0 } }));
  assertEquals(r.noCabe, true);
  assertEquals(r.horas, []);
});

Deno.test('lo que pisa a una cita viva no se ofrece', () => {
  const horas = soloHoras(entrada({ citas: [cita('X', '09:30', '10:00')] }));
  assertEquals(horas, ['09:00', '10:00', '10:15', '10:30']);
});

Deno.test('una cita de otro profesional no estorba', () => {
  const horas = soloHoras(entrada({ citas: [cita('X', '09:30', '10:00', { profesional_id: 'P2' })] }));
  assertEquals(horas.length, 7);
});

Deno.test('lo tapado solo por una terminada se enseña marcado', () => {
  const r = horasDisponibles(entrada({ citas: [cita('X', '09:30', '10:00', { estado: 'completada' })] }));
  const h = r.horas.find((x) => x.hora === '09:30');
  assertEquals(h?.terminada, true);
  assertEquals(r.horas.find((x) => x.hora === '09:00')?.terminada, false);
});

Deno.test('un bloqueo quita sus horas', () => {
  const horas = soloHoras(entrada({
    bloqueos: [{ inicio: iso('09:15'), fin: iso('10:15'), tipo: 'descanso', profesional_id: 'P1' }],
  }));
  assertEquals(horas, ['10:15', '10:30']);
});

Deno.test('dentro de un reposo se ofrece, y marcado', () => {
  const host = cita('H', '09:00', '10:30', { fin_activa: iso('09:15'), fin_espera: iso('10:15') });
  const r = horasDisponibles(entrada({ citas: [host] }));
  assertEquals(r.horas.filter((h) => h.reposo).map((h) => h.hora), ['09:15', '09:30', '09:45']);
  assertEquals(r.huecosReposo, 3);
});

Deno.test('el fin de activa que no cae en la rejilla se ofrece igual (RN-AG-070)', () => {
  const host = cita('H', '09:00', '10:40', { fin_activa: iso('09:20'), fin_espera: iso('10:20') });
  assertEquals(soloHoras(entrada({ citas: [host] })).includes('09:20'), true);
});

Deno.test('el fin de activa no se ofrece si la cita no cabe en el reposo', () => {
  const host = cita('H', '09:00', '09:50', { fin_activa: iso('09:20'), fin_espera: iso('09:40') });
  const r = horasDisponibles(entrada({ citas: [host] }));
  assertEquals(r.horas.some((h) => h.hora === '09:20'), false);
});

Deno.test('el reposo de una cita terminada no es un hueco', () => {
  const host = cita('H', '09:00', '10:30', {
    fin_activa: iso('09:15'), fin_espera: iso('10:15'), estado: 'completada',
  });
  const r = horasDisponibles(entrada({ citas: [host] }));
  assertEquals(r.huecosReposo, 0);
});

Deno.test('con solapamiento nunca un reposo no es un hueco', () => {
  const host = cita('H', '09:00', '10:30', { fin_activa: iso('09:15'), fin_espera: iso('10:15') });
  const r = horasDisponibles(entrada({ citas: [host], modo: 'nunca' }));
  assertEquals(r.huecosReposo, 0);
  assertEquals(r.horas.map((h) => h.hora), ['10:30']);
});

Deno.test('con solapamiento nunca el reposo propio tampoco tapa a otra', () => {
  const t = { activo: 15, espera: 30, activo2: 15 };
  const r = horasDisponibles(entrada({ tiempos: t, citas: [cita('X', '09:30', '09:45')], modo: 'nunca' }));
  // A las 09:15 X caeria dentro del reposo de la nueva: con `reposo` valdria.
  assertEquals(r.horas.some((h) => h.hora === '09:15'), false);
  assertEquals(
    horasDisponibles(entrada({ tiempos: t, citas: [cita('X', '09:30', '09:45')] })).horas.some((h) => h.hora === '09:15'),
    true,
  );
});

Deno.test('la segunda fase activa tambien tiene que caber', () => {
  const t = { activo: 15, espera: 30, activo2: 15 };
  const horas = soloHoras(entrada({ tiempos: t, citas: [cita('X', '09:45', '10:00')] }));
  // A las 09:00 el segundo tramo cae 09:45-10:00, justo encima de X.
  assertEquals(horas.includes('09:00'), false);
  // A las 09:15 X cae dentro de su reposo: cabe.
  assertEquals(horas.includes('09:15'), true);
});

Deno.test('una cita que se mueve no se estorba a si misma', () => {
  const yo = cita('yo', '09:30', '10:00');
  const horas = soloHoras(entrada({ citas: [yo], excluirId: 'yo' }));
  assertEquals(horas.includes('09:30'), true);
});

Deno.test('sugeridas: desde una hora, sin terminadas y con tope', () => {
  const horas = [
    { hora: '09:00', reposo: false, terminada: false },
    { hora: '09:30', reposo: false, terminada: true },
    { hora: '10:00', reposo: false, terminada: false },
    { hora: '10:30', reposo: true, terminada: false },
  ];
  assertEquals(horasSugeridas(horas, '09:15', 2).map((h) => h.hora), ['10:00', '10:30']);
  assertEquals(horasSugeridas(horas, null, 1).map((h) => h.hora), ['09:00']);
});

Deno.test('hora libre mas cercana, antes o despues', () => {
  const horas = [
    { hora: '09:00', reposo: false, terminada: false },
    { hora: '11:00', reposo: false, terminada: false },
    { hora: '10:15', reposo: false, terminada: true },
  ];
  assertEquals(horaLibreMasCercana(horas, '10:15'), '11:00');
  assertEquals(horaLibreMasCercana(horas, '09:15'), '09:00');
  assertEquals(horaLibreMasCercana([], '09:15'), null);
});

Deno.test('encaje en el reposo: cabe y sobra', () => {
  const ctx = { reposoInicio: iso('10:00'), reposoFin: iso('11:00'), duracionReposoMin: 60 };
  assertEquals(encajeEnReposo(ctx, new Date(iso('10:00')), 30), {
    disponibleMin: 60, sobraMin: 0, libreMin: 30, porcentaje: 50,
  });
  assertEquals(encajeEnReposo(ctx, new Date(iso('10:45')), 30), {
    disponibleMin: 15, sobraMin: 15, libreMin: 0, porcentaje: 100,
  });
});

Deno.test('encaje sin hora elegida mira el reposo entero', () => {
  const ctx = { reposoInicio: iso('10:00'), reposoFin: iso('11:00'), duracionReposoMin: 60 };
  assertEquals(encajeEnReposo(ctx, null, 60).libreMin, 0);
});

Deno.test('encaje empezando despues del reposo no da negativos', () => {
  const ctx = { reposoInicio: iso('10:00'), reposoFin: iso('11:00'), duracionReposoMin: 60 };
  const r = encajeEnReposo(ctx, new Date(iso('11:30')), 30);
  assertEquals(r.disponibleMin, 0);
  assertEquals(r.porcentaje, 100);
});
