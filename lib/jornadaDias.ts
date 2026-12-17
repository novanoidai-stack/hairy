// Lo que el registro de jornada no dice por si solo: que dias deberia haber fichaje y no lo hay, y
// que jornadas no se pueden creer. Funciones puras: lo que sale de aqui acaba delante de una
// inspeccion, y acusar a alguien de no fichar un dia de vacaciones no se arregla con perdon.
//
// TRAMPA de las dos tablas: horarios_profesional cuenta 0 = DOMINGO (getDay de JS) y
// negocio_horarios cuenta 0 = LUNES. Es lo mismo que recuerda lib/organizarAgenda.ts.
import type { DiaJornada } from './jornadaTypes';

/**
 * A partir de aqui una jornada no se cree. En produccion hay turnos de 23 horas: la salida se
 * olvido, se ficho a la manana siguiente y el dia queda como si nadie hubiese dormido.
 */
export const UMBRAL_SOSPECHOSA_MIN = 14 * 60;

/** Una cita con el medico no excusa el dia entero: hace falta medio dia de bloqueo por lo menos. */
const MINUTOS_PARA_EXCUSAR_DIA = 4 * 60;

const MINUTOS_DIA = 24 * 60;

export type HorarioPersona = { profesional_id: string; dia_semana: number; hora_inicio?: string | null };
export type AusenciaPersona = { profesional_id: string; inicio: string; fin: string; tipo?: string | null };
export type DiaNegocio = { dia_semana: number; abierto: boolean };

const formatos = new Map<string, Intl.DateTimeFormat>();

function formatoDe(zona: string): Intl.DateTimeFormat {
  let f = formatos.get(zona);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
    formatos.set(zona, f);
  }
  return f;
}

function enZona(instante: Date, zona: string): { dia: string; minuto: number } {
  const p: Record<string, string> = {};
  for (const parte of formatoDe(zona).formatToParts(instante)) p[parte.type] = parte.value;
  return { dia: `${p.year}-${p.month}-${p.day}`, minuto: Number(p.hour) * 60 + Number(p.minute) };
}

/** El dia del calendario en el salon, que no tiene por que ser el del navegador. */
export const fechaEnZona = (instante: Date, zona: string): string => enZona(instante, zona).dia;

/** YYYY-MM-DD a cuentas en UTC: asi el cambio de hora no se come ni repite ningun dia. */
function comoFecha(dia: string): Date {
  const [y, m, d] = dia.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

const siguienteDia = (dia: string) => {
  const f = comoFecha(dia);
  f.setUTCDate(f.getUTCDate() + 1);
  return f.toISOString().slice(0, 10);
};

/** Los dias que un bloqueo deja sin jornada, en la hora del salon. */
function diasExcusados(a: AusenciaPersona, zona: string): string[] {
  const ini = enZona(new Date(a.inicio), zona);
  // Menos un milisegundo: un bloqueo que acaba a las 00:00 no toca el dia que empieza.
  const fin = enZona(new Date(new Date(a.fin).getTime() - 1), zona);
  if (ini.dia === fin.dia) return fin.minuto - ini.minuto >= MINUTOS_PARA_EXCUSAR_DIA ? [ini.dia] : [];
  const dias: string[] = [];
  if (MINUTOS_DIA - ini.minuto >= MINUTOS_PARA_EXCUSAR_DIA) dias.push(ini.dia);
  for (let d = siguienteDia(ini.dia); d < fin.dia; d = siguienteDia(d)) dias.push(d);
  if (fin.minuto >= MINUTOS_PARA_EXCUSAR_DIA) dias.push(fin.dia);
  return dias;
}

/**
 * Por persona, los dias en los que tocaba trabajar y no hay ninguna marca.
 *
 * Solo hasta ayer, porque hoy aun puede fichar. Y no antes de la primera marca del periodo: un
 * salon que empieza a fichar el dia 20 no tiene diecinueve dias sin fichar. Sin ninguna marca no se
 * dice nada, por lo mismo.
 */
export function diasSinFichar({
  dias, horarios, ausencias = [], cierres = [], negocioHorarios = [], desde, hasta, hoy, zona = 'Europe/Madrid', personas,
}: {
  dias: Array<Pick<DiaJornada, 'profesional_id' | 'dia'>>;
  horarios: HorarioPersona[];
  ausencias?: AusenciaPersona[];
  /** cierres_negocio.fecha: festivos y cierres del salon. */
  cierres?: string[];
  /** negocio_horarios: 0 = LUNES. */
  negocioHorarios?: DiaNegocio[];
  desde: string;
  hasta: string;
  hoy: string;
  zona?: string;
  /** Solo estas personas. Sin esto, todas las que tienen horario. */
  personas?: string[];
}): Map<string, string[]> {
  const resultado = new Map<string, string[]>();
  if (dias.length === 0) return resultado;

  const primera = dias.reduce((min, d) => (d.dia < min ? d.dia : min), dias[0].dia);
  const inicio = primera > desde ? primera : desde;

  const conMarca = new Set(dias.map((d) => `${d.profesional_id}|${d.dia}`));
  const cerrado = new Set(cierres);
  const abierto = new Map(negocioHorarios.map((h) => [h.dia_semana, h.abierto]));

  const excusados = new Map<string, Set<string>>();
  for (const a of ausencias) {
    if (a.tipo === 'reserva_temporal') continue;
    const set = excusados.get(a.profesional_id) ?? new Set<string>();
    for (const d of diasExcusados(a, zona)) set.add(d);
    excusados.set(a.profesional_id, set);
  }

  const trabaja = new Map<string, Set<number>>();
  for (const h of horarios) {
    if (personas && !personas.includes(h.profesional_id)) continue;
    const set = trabaja.get(h.profesional_id) ?? new Set<number>();
    set.add(h.dia_semana);
    trabaja.set(h.profesional_id, set);
  }

  for (let d = inicio; d <= hasta && d < hoy; d = siguienteDia(d)) {
    if (cerrado.has(d)) continue;
    const diaSemana = comoFecha(d).getUTCDay();
    if (abierto.get((diaSemana + 6) % 7) === false) continue;
    for (const [persona, diasQueTrabaja] of trabaja) {
      if (!diasQueTrabaja.has(diaSemana)) continue;
      if (conMarca.has(`${persona}|${d}`)) continue;
      if (excusados.get(persona)?.has(d)) continue;
      resultado.set(persona, [...(resultado.get(persona) ?? []), d]);
    }
  }
  return resultado;
}

export const jornadaSospechosa = (d: Pick<DiaJornada, 'minutos'>) => d.minutos >= UMBRAL_SOSPECHOSA_MIN;

export type FilaRegistro = {
  clave: string;
  dia: string;
  profesionalId: string | null;
  profesional: string;
  /** null: tocaba trabajar y no hay ninguna marca. */
  jornada: DiaJornada | null;
  sospechosa: boolean;
};

/** Lo fichado y lo que falta en una sola lista: lo ultimo arriba, que es lo que se viene a mirar. */
export function filasDelRegistro(
  dias: DiaJornada[],
  sinFichar: ReadonlyMap<string, string[]>,
  nombres: ReadonlyMap<string, string>,
): FilaRegistro[] {
  const filas: FilaRegistro[] = dias.map((d, i) => ({
    clave: `${d.dia}-${d.profesional_id}-${i}`,
    dia: d.dia,
    profesionalId: d.profesional_id,
    profesional: d.profesional,
    jornada: d,
    sospechosa: jornadaSospechosa(d),
  }));
  for (const [persona, lista] of sinFichar) {
    for (const dia of lista) {
      filas.push({
        clave: `${dia}-${persona}-sin`,
        dia,
        profesionalId: persona,
        profesional: nombres.get(persona) ?? 'Profesional',
        jornada: null,
        sospechosa: false,
      });
    }
  }
  return filas.sort((a, b) => b.dia.localeCompare(a.dia) || a.profesional.localeCompare(b.profesional, 'es'));
}
