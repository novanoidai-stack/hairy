// El tiempo de la rejilla.
//
// La rejilla pinta RELOJ DE PARED: una cita de las 10:00 cae a la altura de las
// 10:00 el dia del cambio de hora igual que cualquier otro. Por eso aqui se
// trabaja con minutos del dia leidos del reloj local, y no restando milisegundos
// desde la medianoche: el 25 de octubre, entre las 00:00 y las 10:00 hay 11 horas
// reales, y restar ms desplazaria toda la manana una hora.
//
// Puro: sin React y sin leer el reloj. El "ahora" siempre entra por parametro.

export const MINUTO_MS = 60000;
export const DIA_MIN = 24 * 60;

/** Rango respaldo cuando el dia no dice nada (ni horario, ni citas). */
export const RANGO_RESPALDO: RangoDia = { iniMin: 9 * 60, finMin: 20 * 60 };

export interface RangoDia {
  /** Minuto del dia en que empieza la rejilla, en hora en punto. */
  iniMin: number;
  /** Minuto del dia en que acaba, en hora en punto. */
  finMin: number;
}

/** Fecha local YYYY-MM-DD. `cierres_negocio.fecha` se compara contra esto. */
export function claveDia(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

export function mismoDia(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** Minutos de reloj de un instante, dentro de su propio dia. */
export function minutosDelDia(d: Date): number {
  return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
}

/**
 * Minutos de reloj de un instante RELATIVOS a `dia`. Lo que cae antes de ese dia
 * se queda en 0 y lo que cae despues en 1440: una cita que cruza la medianoche se
 * pinta hasta el final de la rejilla, no da la vuelta.
 */
export function minutosEnDia(instante: Date | string | number, dia: Date): number {
  const d = instante instanceof Date ? instante : new Date(instante);
  if (mismoDia(d, dia)) return minutosDelDia(d);
  const inicio = new Date(dia);
  inicio.setHours(0, 0, 0, 0);
  return d.getTime() < inicio.getTime() ? 0 : DIA_MIN;
}

/** "09:30" o "09:30:00" a minutos. Null si no se puede leer. */
export function horaAMinutos(hhmm: string | null | undefined): number | null {
  if (!hhmm) return null;
  const [h, m] = String(hhmm).split(':').map(Number);
  if (!Number.isFinite(h)) return null;
  return h * 60 + (Number.isFinite(m) ? m : 0);
}

export function minutosAHora(min: number): string {
  const total = Math.max(0, Math.round(min));
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Instante del `dia` que marca el reloj a esos minutos. setHours respeta el huso. */
export function enDia(dia: Date, minutos: number): Date {
  const d = new Date(dia);
  d.setHours(Math.floor(minutos / 60), Math.round(minutos % 60), 0, 0);
  return d;
}

export function horaDe(instante: string | number | Date): string {
  const d = instante instanceof Date ? instante : new Date(instante);
  return minutosAHora(d.getHours() * 60 + d.getMinutes());
}

/** Duracion legible: "45 min", "1 h", "1 h 30 min". */
export function duracionTexto(minutos: number): string {
  const m = Math.max(0, Math.round(minutos));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const resto = m % 60;
  return resto === 0 ? `${h} h` : `${h} h ${resto} min`;
}

export interface EntradaRango {
  dia: Date;
  horarioSalon?: { abierto?: boolean | null; apertura?: string | null; cierre?: string | null } | null;
  /** Turnos de ese dia de los profesionales en pantalla. */
  turnos?: { hora_inicio?: string | null; hora_fin?: string | null }[];
  citas?: { inicio: string; fin: string }[];
  respaldo?: RangoDia;
  /** `showOutsideHours`: las 24 horas, para poder crear citas excepcionales. */
  mostrarFueraDeHorario?: boolean;
}

/**
 * Las horas que tiene que enseñar la rejilla ese dia.
 *
 * Antes eran dos constantes (9 a 20) para todos los salones: uno que abre a las
 * 8 no veia sus citas de las 8 y uno que cierra a las 22 no podia soltar nada
 * despues de las 20. Ahora manda lo que dice el dia: el horario del salon, los
 * turnos del equipo y, por encima de todo, las citas, que nunca se quedan fuera.
 */
export function rangoDelDia(e: EntradaRango): RangoDia {
  if (e.mostrarFueraDeHorario) return { iniMin: 0, finMin: DIA_MIN };
  const respaldo = e.respaldo ?? RANGO_RESPALDO;
  let ini: number | null = null;
  let fin: number | null = null;
  const abarcar = (a: number | null, b: number | null) => {
    if (a != null) ini = ini == null ? a : Math.min(ini, a);
    if (b != null) fin = fin == null ? b : Math.max(fin, b);
  };

  const s = e.horarioSalon;
  if (s && s.abierto !== false) abarcar(horaAMinutos(s.apertura), horaAMinutos(s.cierre));
  for (const t of e.turnos ?? []) abarcar(horaAMinutos(t.hora_inicio), horaAMinutos(t.hora_fin));
  if (ini == null || fin == null) {
    ini = respaldo.iniMin;
    fin = respaldo.finMin;
  }
  for (const c of e.citas ?? []) {
    abarcar(minutosEnDia(c.inicio, e.dia), minutosEnDia(c.fin, e.dia));
  }

  const iniMin = Math.max(0, Math.floor((ini as number) / 60) * 60);
  const finMin = Math.min(DIA_MIN, Math.ceil((fin as number) / 60) * 60);
  // Una rejilla sin altura no se puede ni pulsar.
  return finMin > iniMin ? { iniMin, finMin } : { iniMin, finMin: Math.min(DIA_MIN, iniMin + 60) };
}

export type VistaPeriodo = 'day' | 'week' | 'month';

/**
 * Las flechas mueven el PERIODO que estas viendo. En Mes, ojo al 31: pasar de mes
 * desde un dia que el destino no tiene se desbordaria (31 ene + 1 mes = 3 mar).
 */
export function moverPeriodo(fecha: Date, vista: VistaPeriodo, dir: -1 | 1): Date {
  const d = new Date(fecha);
  if (vista === 'week') {
    d.setDate(d.getDate() + 7 * dir);
    return d;
  }
  if (vista === 'month') {
    const dia = d.getDate();
    const destino = new Date(d.getFullYear(), d.getMonth() + dir, 1);
    const ultimo = new Date(destino.getFullYear(), destino.getMonth() + 1, 0).getDate();
    destino.setDate(Math.min(dia, ultimo));
    return destino;
  }
  d.setDate(d.getDate() + dir);
  return d;
}

/** Primer dia de la semana de esa fecha, a las 00:00. 1 = lunes, 0 = domingo. */
export function inicioSemana(fecha: Date, primerDia: 0 | 1 = 1): Date {
  const d = new Date(fecha);
  d.setDate(d.getDate() - ((d.getDay() - primerDia + 7) % 7));
  d.setHours(0, 0, 0, 0);
  return d;
}

export function diasDeSemana(fecha: Date, primerDia: 0 | 1 = 1): Date[] {
  const primero = inicioSemana(fecha, primerDia);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(primero);
    d.setDate(d.getDate() + i);
    return d;
  });
}

/** Iniciales de los dias en el orden de la semana del salon. */
export function letrasDeSemana(primerDia: 0 | 1 = 1): string[] {
  const lunesPrimero = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  return primerDia === 1 ? lunesPrimero : ['D', ...lunesPrimero.slice(0, 6)];
}

/** Celdas de un mes. Null = hueco de relleno antes del dia 1 y despues del ultimo. */
export function celdasDeMes(anio: number, mes: number, primerDia: 0 | 1 = 1): (number | null)[] {
  const desplazamiento = (new Date(anio, mes, 1).getDay() - primerDia + 7) % 7;
  const dias = new Date(anio, mes + 1, 0).getDate();
  const celdas: (number | null)[] = [];
  for (let i = 0; i < desplazamiento; i++) celdas.push(null);
  for (let d = 1; d <= dias; d++) celdas.push(d);
  while (celdas.length % 7) celdas.push(null);
  return celdas;
}
