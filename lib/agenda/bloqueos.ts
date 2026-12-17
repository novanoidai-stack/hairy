// Poner un bloqueo. Una sola forma para los dos sitios desde los que se hace.
//
// Hasta ahora habia dos: el atajo de la agenda (un profesional, un rato, sin mirar
// si habia citas debajo) y el modal de Equipo (varios profesionales, dias sueltos,
// repeticion y conflictos). Esto es la logica del segundo, pura y con tests, para
// que el compositor pueda hacerlo todo desde el hueco. El formato de `recurrencia`
// no cambia: Equipo lo sigue leyendo.

export const TIPOS_BLOQUEO = [
  { tipo: 'descanso', etiqueta: 'Descanso', ayuda: 'Comida, café, un rato fuera' },
  { tipo: 'baja', etiqueta: 'Baja médica', ayuda: 'Ausencia por baja médica' },
  { tipo: 'otro', etiqueta: 'Otra ausencia', ayuda: 'Asunto propio u otra falta de disponibilidad' },
  { tipo: 'reunion', etiqueta: 'Reunión', ayuda: 'Con el equipo o con proveedores' },
  { tipo: 'formacion', etiqueta: 'Formación', ayuda: 'Curso o taller' },
  { tipo: 'vacaciones', etiqueta: 'Vacaciones', ayuda: 'Días libres' },
] as const;

export const DURACIONES_BLOQUEO = [15, 30, 60, 120, 240] as const;

export type FrecuenciaBloqueo = 'diaria' | 'semanal' | 'bisemanal' | 'mensual';

export interface RepeticionBloqueo {
  frecuencia: FrecuenciaBloqueo;
  /** 0 = domingo, como `Date#getDay`. */
  diasSemana: number[];
  diaMes: number;
  /** AAAA-MM-DD. */
  hasta: string;
}

export interface PlanBloqueo {
  /** AAAA-MM-DD del primer dia. */
  desde: string;
  /** AAAA-MM-DD del ultimo dia. Sin el, un solo dia. */
  hasta?: string | null;
  todoElDia: boolean;
  /** HH:MM */
  horaInicio: string;
  /** HH:MM */
  horaFin: string;
  repeticion?: RepeticionBloqueo | null;
}

export interface RangoBloqueo {
  inicio: string;
  fin: string;
}

const MAX_INSTANCIAS = 400;

function rangoDelDia(dia: Date, plan: PlanBloqueo): RangoBloqueo {
  const [hi, mi] = plan.todoElDia ? [0, 0] : plan.horaInicio.split(':').map(Number);
  const [hf, mf] = plan.todoElDia ? [23, 59] : plan.horaFin.split(':').map(Number);
  const inicio = new Date(dia);
  inicio.setHours(hi, mi, 0, 0);
  const fin = new Date(dia);
  fin.setHours(hf, mf, 0, 0);
  return { inicio: inicio.toISOString(), fin: fin.toISOString() };
}

const aDia = (iso: string) => new Date(`${iso}T12:00:00`);

/**
 * Un rango por dia afectado. Unas vacaciones de una semana son siete filas, no
 * una que cruza la noche: asi las pinta y las lee todo lo demas.
 */
export function rangosDeBloqueo(plan: PlanBloqueo): RangoBloqueo[] {
  const desde = aDia(plan.desde);
  const rep = plan.repeticion;
  const out: RangoBloqueo[] = [];
  if (rep) {
    const limite = aDia(rep.hasta);
    const cursor = new Date(desde);
    while (cursor <= limite && out.length < MAX_INSTANCIAS) {
      const dow = cursor.getDay();
      let incluir = false;
      if (rep.frecuencia === 'diaria') incluir = true;
      else if (rep.frecuencia === 'semanal') incluir = rep.diasSemana.includes(dow);
      else if (rep.frecuencia === 'bisemanal') {
        const semanas = Math.floor((cursor.getTime() - desde.getTime()) / (7 * 86400000));
        incluir = semanas % 2 === 0 && rep.diasSemana.includes(dow);
      } else incluir = cursor.getDate() === rep.diaMes;
      if (incluir) out.push(rangoDelDia(cursor, plan));
      cursor.setDate(cursor.getDate() + 1);
    }
    return out;
  }
  const hasta = plan.hasta ? aDia(plan.hasta) : desde;
  const cursor = new Date(desde);
  while (cursor <= hasta && out.length < MAX_INSTANCIAS) {
    out.push(rangoDelDia(cursor, plan));
    cursor.setDate(cursor.getDate() + 1);
  }
  return out;
}

export function recurrenciaJson(rep: RepeticionBloqueo): string {
  return JSON.stringify({
    frecuencia: rep.frecuencia,
    dias_semana: rep.frecuencia === 'semanal' || rep.frecuencia === 'bisemanal' ? rep.diasSemana : undefined,
    dia_mes: rep.frecuencia === 'mensual' ? rep.diaMes : undefined,
    fecha_fin: rep.hasta,
  });
}

export interface CitaConRango {
  inicio: string;
  fin: string;
  profesional_id?: string | null;
}

/**
 * Citas que quedan debajo del bloqueo. Compara por instante, no por texto: lo que
 * llega de la BD y lo calculado aqui no tienen por que escribirse igual.
 */
export function citasBajoBloqueo<T extends CitaConRango>(
  citas: T[],
  rangos: RangoBloqueo[],
  profesionales: string[],
): T[] {
  const tramos = rangos.map((r) => [new Date(r.inicio).getTime(), new Date(r.fin).getTime()]);
  return citas.filter((c) => {
    if (!profesionales.includes(c.profesional_id ?? '')) return false;
    const ini = new Date(c.inicio).getTime();
    const fin = new Date(c.fin).getTime();
    return tramos.some(([a, b]) => ini < b && fin > a);
  });
}

/** «HH:MM» de sumar minutos, sin pasarse de medianoche. */
export function sumarHora(hora: string, minutos: number): string {
  const [h, m] = hora.split(':').map(Number);
  const total = Math.min(23 * 60 + 59, h * 60 + m + minutos);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** Comprueba el plan antes de tocar la BD. Devuelve que corregir, o null. */
export function errorDePlan(plan: PlanBloqueo, profesionales: string[]): string | null {
  if (profesionales.length === 0) return 'Elige al menos un profesional.';
  if (!plan.todoElDia && plan.horaFin <= plan.horaInicio) return 'La hora de fin tiene que ser posterior a la de inicio.';
  if (plan.hasta && plan.hasta < plan.desde) return 'La fecha de fin no puede ser anterior a la de inicio.';
  if (plan.repeticion) {
    const r = plan.repeticion;
    if ((r.frecuencia === 'semanal' || r.frecuencia === 'bisemanal') && r.diasSemana.length === 0) {
      return 'Elige al menos un día de la semana.';
    }
    if (rangosDeBloqueo(plan).length === 0) {
      return 'La repetición no cae en ningún día de ese periodo. Revisa las fechas.';
    }
  }
  return null;
}
