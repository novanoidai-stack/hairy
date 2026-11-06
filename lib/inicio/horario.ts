// La semana del salon: los datos, el gesto de pintarla y las dos tablas donde acaba.
//
// LAS DOS TABLAS CUENTAN AL REVES (scripts/vigilantes/horarios-convenio.mjs):
//   negocio_horarios.dia_semana     -> 0 = LUNES
//   horarios_profesional.dia_semana -> 0 = DOMINGO
// El asistente anterior copiaba el numero tal cual, asi que un salon nuevo quedaba con
// la disponibilidad de cada profesional corrida un dia: abierto de lunes a sabado en
// Ajustes y reservable de domingo a viernes en el portal. Ese vigilante solo mira SQL.
// Por eso la conversion vive aqui, en una funcion pura y con test, y no se repite.

import type { DiaHorario, SemanaHorario } from './tipos';

export const NOMBRES_DIA = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'] as const;
export const LETRAS_DIA = ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as const;

// Una celda del gesto. Media hora: el cuarto de hora se afina luego en Ajustes.
export const MIN_CELDA = 30;

export interface Rango {
  desde: number; // minutos desde medianoche
  hasta: number;
}

export const RANGO_BASE: Rango = { desde: 7 * 60, hasta: 22 * 60 };

export function aMinutos(hora: string | null | undefined): number | null {
  if (!hora) return null;
  const m = /^(\d{1,2}):(\d{2})/.exec(hora);
  if (!m) return null;
  const min = Number(m[1]) * 60 + Number(m[2]);
  return Number.isFinite(min) ? min : null;
}

export function aHora(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function diaCerrado(): DiaHorario {
  return { abierto: false, apertura: null, cierre: null, pausaInicio: null, pausaFin: null };
}

function diaAbierto(apertura: string, cierre: string): DiaHorario {
  return { abierto: true, apertura, cierre, pausaInicio: null, pausaFin: null };
}

// El horario mas comun en un salon de barrio. Se parte de el para que la mayoria
// solo tenga que retocar, no dibujar desde cero.
export function semanaPorDefecto(): SemanaHorario {
  return [
    diaAbierto('09:30', '20:00'),
    diaAbierto('09:30', '20:00'),
    diaAbierto('09:30', '20:00'),
    diaAbierto('09:30', '20:00'),
    diaAbierto('09:30', '20:00'),
    diaAbierto('09:00', '14:00'),
    diaCerrado(),
  ];
}

// Si el salon ya tenia horas fuera de lo normal, la rejilla crece para enseñarlas.
// Recortarlas en silencio las borraria al guardar.
export function rangoDe(semana: SemanaHorario): Rango {
  let desde = RANGO_BASE.desde;
  let hasta = RANGO_BASE.hasta;
  for (const d of semana) {
    if (!d.abierto) continue;
    const a = aMinutos(d.apertura);
    const c = aMinutos(d.cierre);
    if (a !== null) desde = Math.min(desde, Math.floor(a / 60) * 60);
    if (c !== null) hasta = Math.max(hasta, Math.ceil(c / 60) * 60);
  }
  return { desde, hasta };
}

export function filasDe(rango: Rango): number {
  return Math.round((rango.hasta - rango.desde) / MIN_CELDA);
}

export function celdasDe(dia: DiaHorario, rango: Rango): boolean[] {
  const filas = filasDe(rango);
  const out = new Array<boolean>(filas).fill(false);
  if (!dia.abierto) return out;
  const a = aMinutos(dia.apertura);
  const c = aMinutos(dia.cierre);
  if (a === null || c === null) return out;
  const pi = aMinutos(dia.pausaInicio);
  const pf = aMinutos(dia.pausaFin);
  for (let i = 0; i < filas; i++) {
    const ini = rango.desde + i * MIN_CELDA;
    const fin = ini + MIN_CELDA;
    const dentro = ini < c && fin > a;
    const enPausa = pi !== null && pf !== null && ini >= pi && fin <= pf;
    out[i] = dentro && !enPausa;
  }
  return out;
}

// De celdas pintadas a lo que cabe en una fila de negocio_horarios: una apertura, un
// cierre y UNA pausa. Si alguien pinta tres tramos, manda el hueco mas largo: lo demas
// queda abierto, y al repintar la rejilla se ve exactamente lo que se va a guardar.
export function diaDesdeCeldas(celdas: boolean[], rango: Rango): DiaHorario {
  const tramos: [number, number][] = [];
  let inicio = -1;
  for (let i = 0; i <= celdas.length; i++) {
    const on = i < celdas.length && celdas[i];
    if (on && inicio < 0) inicio = i;
    if (!on && inicio >= 0) {
      tramos.push([inicio, i]);
      inicio = -1;
    }
  }
  if (tramos.length === 0) return diaCerrado();

  const aHoraFila = (i: number) => aHora(rango.desde + i * MIN_CELDA);
  const dia = diaAbierto(aHoraFila(tramos[0][0]), aHoraFila(tramos[tramos.length - 1][1]));
  let mayor = 0;
  for (let t = 1; t < tramos.length; t++) {
    const hueco = tramos[t][0] - tramos[t - 1][1];
    if (hueco > mayor) {
      mayor = hueco;
      dia.pausaInicio = aHoraFila(tramos[t - 1][1]);
      dia.pausaFin = aHoraFila(tramos[t][0]);
    }
  }
  return dia;
}

export interface Celda {
  dia: number;
  fila: number;
}

// El gesto: un rectangulo entre dos celdas se pinta o se borra de golpe. Lunes 9:30 a
// viernes 20:00 es un solo arrastre, y borrar la comida de toda la semana, otro.
export function pintar(
  semana: SemanaHorario,
  a: Celda,
  b: Celda,
  valor: boolean,
  rango: Rango,
): SemanaHorario {
  const d0 = Math.min(a.dia, b.dia);
  const d1 = Math.max(a.dia, b.dia);
  const f0 = Math.min(a.fila, b.fila);
  const f1 = Math.max(a.fila, b.fila);
  return semana.map((dia, d) => {
    if (d < d0 || d > d1) return dia;
    const celdas = celdasDe(dia, rango);
    for (let f = f0; f <= f1 && f < celdas.length; f++) if (f >= 0) celdas[f] = valor;
    return diaDesdeCeldas(celdas, rango);
  });
}

export function alternarDia(semana: SemanaHorario, dia: number): SemanaHorario {
  return semana.map((d, i) => {
    if (i !== dia) return d;
    if (d.abierto) return diaCerrado();
    // Al reabrir un dia se copia el dia abierto mas cercano: casi siempre es lo que se
    // quiere, y si no, un arrastre lo arregla.
    const orden = [...semana.keys()].sort((x, y) => Math.abs(x - dia) - Math.abs(y - dia));
    const modelo = orden.map((i2) => semana[i2]).find((x) => x.abierto);
    return modelo ? { ...modelo } : diaAbierto('09:30', '20:00');
  });
}

const mismaJornada = (a: DiaHorario, b: DiaHorario) =>
  a.abierto === b.abierto &&
  a.apertura === b.apertura &&
  a.cierre === b.cierre &&
  a.pausaInicio === b.pausaInicio &&
  a.pausaFin === b.pausaFin;

function horaLegible(h: string | null): string {
  if (!h) return '';
  return h.startsWith('0') ? h.slice(1) : h;
}

export function jornadaTexto(d: DiaHorario): string {
  if (!d.abierto) return 'cerrado';
  const fin = horaLegible(d.cierre);
  const ini = horaLegible(d.apertura);
  if (d.pausaInicio && d.pausaFin) {
    return `${ini} a ${horaLegible(d.pausaInicio)} y ${horaLegible(d.pausaFin)} a ${fin}`;
  }
  return `${ini} a ${fin}`;
}

// La semana en una frase, para confirmar el gesto y para quien no puede usarlo.
export function resumenSemana(semana: SemanaHorario): string {
  const grupos: { desde: number; hasta: number }[] = [];
  semana.forEach((d, i) => {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && mismaJornada(semana[ultimo.hasta], d)) ultimo.hasta = i;
    else grupos.push({ desde: i, hasta: i });
  });
  return grupos
    .map(({ desde, hasta }) => {
      const nombre = desde === hasta
        ? NOMBRES_DIA[desde]
        : `${NOMBRES_DIA[desde]} a ${NOMBRES_DIA[hasta].toLowerCase()}`;
      return `${nombre}: ${jornadaTexto(semana[desde])}`;
    })
    .join(' · ');
}

export const hayAlgunDiaAbierto = (semana: SemanaHorario) =>
  semana.some((d) => d.abierto && d.apertura && d.cierre);

// --- Las dos tablas ---------------------------------------------------------

export interface FilaNegocioHorario {
  dia_semana: number;
  abierto: boolean;
  apertura: string | null;
  cierre: string | null;
  pausa_inicio: string | null;
  pausa_fin: string | null;
}

export function aNegocioHorarios(semana: SemanaHorario): FilaNegocioHorario[] {
  return semana.map((d, i) => ({
    dia_semana: i, // 0 = lunes
    abierto: d.abierto,
    apertura: d.abierto ? d.apertura : null,
    cierre: d.abierto ? d.cierre : null,
    pausa_inicio: d.abierto ? d.pausaInicio : null,
    pausa_fin: d.abierto ? d.pausaFin : null,
  }));
}

export function desdeNegocioHorarios(
  filas: { dia_semana: number; abierto: boolean | null; apertura: string | null; cierre: string | null; pausa_inicio?: string | null; pausa_fin?: string | null }[],
): SemanaHorario | null {
  if (!filas.length) return null;
  const semana: SemanaHorario = Array.from({ length: 7 }, () => diaCerrado());
  for (const f of filas) {
    if (f.dia_semana < 0 || f.dia_semana > 6) continue;
    semana[f.dia_semana] = f.abierto
      ? {
          abierto: true,
          apertura: f.apertura?.slice(0, 5) ?? null,
          cierre: f.cierre?.slice(0, 5) ?? null,
          pausaInicio: f.pausa_inicio?.slice(0, 5) ?? null,
          pausaFin: f.pausa_fin?.slice(0, 5) ?? null,
        }
      : diaCerrado();
  }
  return semana;
}

export interface FranjaProfesional {
  dia_semana: number; // 0 = DOMINGO
  turno: 1 | 2;
  hora_inicio: string;
  hora_fin: string;
}

// El dia de la semana del salon (0 = lunes) en la tabla de los profesionales
// (0 = domingo). La pausa son dos turnos: disponibilidad_publica genera huecos por
// franja, asi que una jornada partida sin dos filas ofreceria citas a la hora de comer.
export function aFranjasProfesional(semana: SemanaHorario): FranjaProfesional[] {
  const out: FranjaProfesional[] = [];
  semana.forEach((d, i) => {
    if (!d.abierto || !d.apertura || !d.cierre) return;
    const dia_semana = (i + 1) % 7;
    if (d.pausaInicio && d.pausaFin) {
      out.push({ dia_semana, turno: 1, hora_inicio: d.apertura, hora_fin: d.pausaInicio });
      out.push({ dia_semana, turno: 2, hora_inicio: d.pausaFin, hora_fin: d.cierre });
    } else {
      out.push({ dia_semana, turno: 1, hora_inicio: d.apertura, hora_fin: d.cierre });
    }
  });
  return out;
}
