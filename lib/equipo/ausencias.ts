// Bloqueos y ausencias de una persona: tipos, repeticiones y lo que hay que hacer al borrar.
//
// Lo que se escribe en bloqueos_profesional lo leen la agenda, el portal y los agentes, asi que aqui
// no hay opiniones: solo calculos con test. Lo que habla con la BD vive en los componentes.
import { aFecha, deFecha, diaProfesional, diasEntre, lunesDe, numeroDia, sumarDias, type Fecha } from './fechas';

export type FilaBloqueo = {
  id: string;
  profesional_id: string;
  tipo: string;
  inicio: string;
  fin: string;
  motivo?: string | null;
  recurrencia?: string | null;
  recurrencia_padre_id?: string | null;
};

export const TIPOS_AUSENCIA = [
  { valor: 'vacaciones', etiqueta: 'Vacaciones' },
  { valor: 'baja', etiqueta: 'Baja' },
  { valor: 'descanso', etiqueta: 'Descanso' },
  { valor: 'formacion', etiqueta: 'Formación' },
  { valor: 'reunion', etiqueta: 'Reunión' },
  { valor: 'otro', etiqueta: 'Otra ausencia' },
] as const;

export const etiquetaAusencia = (tipo: string): string =>
  TIPOS_AUSENCIA.find((t) => t.valor === tipo)?.etiqueta ?? 'Ausencia';

// Las peticiones de Mi jornada viajan con este prefijo en `motivo` hasta que se aprueban en Bandeja.
export const esPendiente = (b: { motivo?: string | null }): boolean => !!b.motivo?.startsWith('[PENDIENTE]');
export const motivoLimpio = (b: { motivo?: string | null }): string | null =>
  (b.motivo ?? '').replace(/^\[PENDIENTE\]\s*/, '').trim() || null;

/** `reserva_temporal` es el hueco que retiene el portal mientras alguien paga: no es una ausencia. */
export const esAusencia = (b: { tipo: string }): boolean => b.tipo !== 'reserva_temporal';

// ---------------------------------------------------------------------------
// Repeticiones
// ---------------------------------------------------------------------------
export type Frecuencia = 'diaria' | 'semanal' | 'bisemanal' | 'mensual';

export type Repeticion = {
  frecuencia: Frecuencia;
  /** Convenio de Date.getDay(): 0 = domingo. */
  diasSemana: number[];
  diaMes: number;
  desde: Fecha;
  hasta: Fecha;
};

/**
 * Dias en los que cae una repeticion. Las semanas alternas se cuentan por semana de calendario: antes
 * se median en milisegundos desde el primer dia, y el dia del cambio de hora la cuenta se corria.
 */
export function diasDeRepeticion(r: Repeticion, tope = 400): Fecha[] {
  const dias: Fecha[] = [];
  const lunesInicial = lunesDe(r.desde);
  for (let f = r.desde; f <= r.hasta && dias.length < tope; f = sumarDias(f, 1)) {
    const dia = diaProfesional(f);
    const cae =
      r.frecuencia === 'diaria' ? true
      : r.frecuencia === 'semanal' ? r.diasSemana.includes(dia)
      : r.frecuencia === 'bisemanal'
        ? r.diasSemana.includes(dia) && (diasEntre(lunesInicial, lunesDe(f)) / 7) % 2 === 0
      : numeroDia(f) === r.diaMes;
    if (cae) dias.push(f);
  }
  return dias;
}

export function textoRepeticion(json: string | null | undefined): string | null {
  if (!json) return null;
  try {
    const r = JSON.parse(json);
    const nombres = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
    const dias = (r.dias_semana ?? []).map((d: number) => nombres[d] ?? d).join(', ');
    if (r.frecuencia === 'diaria') return 'Cada día';
    if (r.frecuencia === 'semanal') return dias ? `Cada semana: ${dias}` : 'Cada semana';
    if (r.frecuencia === 'bisemanal') return dias ? `Cada dos semanas: ${dias}` : 'Cada dos semanas';
    if (r.frecuencia === 'mensual') return r.dia_mes ? `Cada mes, el día ${r.dia_mes}` : 'Cada mes';
    return null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// De lo que se elige a filas
// ---------------------------------------------------------------------------
export type Rango = { inicio: string; fin: string };
export type HorasAusencia = { todoElDia: boolean; horaInicio: string; horaFin: string };

// El dia completo se guarda de 00:00 a 23:59: es el par que reconoce el editor.
export function rangoDeDia(f: Fecha, h: HorasAusencia): Rango {
  return {
    inicio: deFecha(f, h.todoElDia ? '00:00' : h.horaInicio).toISOString(),
    fin: deFecha(f, h.todoElDia ? '23:59' : h.horaFin).toISOString(),
  };
}

/** Del X al Y sin horas es un solo bloqueo: unas vacaciones son una cosa, no catorce. */
export function rangosDeAusencia(dias: Fecha[], h: HorasAusencia, continuo: boolean): Rango[] {
  const orden = [...dias].sort();
  if (orden.length === 0) return [];
  if (continuo && h.todoElDia) {
    return [{ inicio: deFecha(orden[0], '00:00').toISOString(), fin: deFecha(orden[orden.length - 1], '23:59').toISOString() }];
  }
  return orden.map((f) => rangoDeDia(f, h));
}

export function diasDelTramo(desde: Fecha, hasta: Fecha): Fecha[] {
  const dias: Fecha[] = [];
  for (let f = desde; f <= hasta && dias.length < 400; f = sumarDias(f, 1)) dias.push(f);
  return dias;
}

export function errorDeHoras(h: HorasAusencia): string | null {
  if (h.todoElDia) return null;
  if (!h.horaInicio || !h.horaFin) return 'Indica la hora de inicio y la de fin.';
  return h.horaFin <= h.horaInicio ? 'La hora de fin tiene que ser posterior a la de inicio.' : null;
}

/** Se compara como instantes: como texto, `...+00:00` y `...000Z` no ordenan igual. */
export function chocaConAlguno(cita: { inicio: string; fin: string }, rangos: Rango[]): boolean {
  const ini = new Date(cita.inicio).getTime();
  const fin = new Date(cita.fin).getTime();
  return rangos.some((r) => ini < new Date(r.fin).getTime() && fin > new Date(r.inicio).getTime());
}

// ---------------------------------------------------------------------------
// Borrar
// ---------------------------------------------------------------------------
export type PlanBorrado = {
  /** Hija que pasa a encabezar la serie. */
  promover: { id: string; recurrencia: string | null } | null;
  /** Hijas que deben apuntar a la nueva cabeza. */
  reapuntar: string[];
  borrar: string[];
};

/**
 * Borrar UNA fila de una serie. La primera es la madre, y el FK recurrencia_padre_id va ON DELETE
 * CASCADE: borrarla sin mas se llevaba la serie entera aunque el boton dijera "eliminar este". Por eso
 * antes se promociona a la siguiente.
 */
export function planBorrarUna(fila: FilaBloqueo, hijas: FilaBloqueo[]): PlanBorrado {
  if (fila.recurrencia_padre_id || hijas.length === 0) return { promover: null, reapuntar: [], borrar: [fila.id] };
  const orden = [...hijas].sort((a, b) => new Date(a.inicio).getTime() - new Date(b.inicio).getTime());
  return {
    promover: { id: orden[0].id, recurrencia: fila.recurrencia ?? null },
    reapuntar: orden.slice(1).map((h) => h.id),
    borrar: [fila.id],
  };
}

// ---------------------------------------------------------------------------
// Lista
// ---------------------------------------------------------------------------
export type GrupoAusencia = {
  clave: string;
  tipo: string;
  filas: FilaBloqueo[];
  desde: Fecha;
  hasta: Fecha;
  diaCompleto: boolean;
  pendiente: boolean;
  motivo: string | null;
  serie: boolean;
  repeticion: string | null;
};

const fechaLocal = (iso: string): Fecha => aFecha(new Date(iso));

/** Mas de 20 horas seguidas es un dia entero, aunque Mi jornada lo guarde corrido por el huso. */
export const pareceDiaCompleto = (b: { inicio: string; fin: string }): boolean => {
  const i = new Date(b.inicio);
  const f = new Date(b.fin);
  return f.getTime() - i.getTime() >= 20 * 3600000 || (i.getHours() === 0 && i.getMinutes() === 0 && f.getHours() === 23 && f.getMinutes() === 59);
};

/**
 * Un dia suelto por fila es como se guardan las ausencias, pero nadie piensa asi: dos semanas de
 * vacaciones se leen como una sola linea y una serie tambien.
 */
export function agruparAusencias(bloqueos: FilaBloqueo[]): GrupoAusencia[] {
  const orden = bloqueos.filter(esAusencia).sort((a, b) => new Date(a.inicio).getTime() - new Date(b.inicio).getTime());
  const grupos: GrupoAusencia[] = [];
  const series = new Map<string, GrupoAusencia>();

  for (const b of orden) {
    const desde = fechaLocal(b.inicio);
    const hasta = fechaLocal(b.fin);
    const completo = pareceDiaCompleto(b);
    const cabeza = b.recurrencia_padre_id ?? (b.recurrencia ? b.id : null);
    if (cabeza) {
      const previa = series.get(cabeza);
      if (previa) {
        previa.filas.push(b);
        if (hasta > previa.hasta) previa.hasta = hasta;
        previa.repeticion = previa.repeticion ?? textoRepeticion(b.recurrencia);
        continue;
      }
      const nueva: GrupoAusencia = {
        clave: `serie:${cabeza}`, tipo: b.tipo, filas: [b], desde, hasta, diaCompleto: completo,
        pendiente: esPendiente(b), motivo: motivoLimpio(b), serie: true, repeticion: textoRepeticion(b.recurrencia),
      };
      series.set(cabeza, nueva);
      grupos.push(nueva);
      continue;
    }
    const ultimo = [...grupos].reverse().find((g) => !g.serie);
    const seguido = ultimo && completo && ultimo.diaCompleto && ultimo.tipo === b.tipo &&
      ultimo.pendiente === esPendiente(b) && ultimo.motivo === motivoLimpio(b) && desde <= sumarDias(ultimo.hasta, 1);
    if (ultimo && seguido) {
      ultimo.filas.push(b);
      if (hasta > ultimo.hasta) ultimo.hasta = hasta;
      continue;
    }
    grupos.push({
      clave: b.id, tipo: b.tipo, filas: [b], desde, hasta, diaCompleto: completo,
      pendiente: esPendiente(b), motivo: motivoLimpio(b), serie: false, repeticion: null,
    });
  }
  return grupos;
}
