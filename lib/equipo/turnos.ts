// Quien trabaja cuando: el estado de una persona en un dia y la semana del equipo.
//
// Sale de tres tablas que se contradicen a proposito: horarios_profesional (la plantilla semanal),
// bloqueos_profesional (lo que la rompe) y negocio_horarios + cierres_negocio (lo que abre el local).
// Dos reglas, copiadas de lo que hace la disponibilidad real (slots_portal, hueco_libre):
//   - Un dia sin franjas no se reserva: es un dia libre, no "sin restriccion".
//   - cierres_negocio cierra a todos. negocio_horarios NO limita al portal: si alguien tiene turno un
//     dia que el salon no abre, el portal ofrece esas horas. Por eso se avisa, no se esconde.
import { horaAMin } from '../horariosFranjas';
import { esAusencia, esPendiente, etiquetaAusencia, type FilaBloqueo } from './ausencias';
import { DIAS_LUNES_PRIMERO, deFecha, diaProfesional, diaSalon, mayuscula, NOMBRES_DIA, profesionalASalon, sumarDias, textoDiaDesde, type Fecha } from './fechas';
import { local } from '../negocio/local';

export type FilaHorario = { id?: string; profesional_id: string; dia_semana: number; hora_inicio: string; hora_fin: string; turno?: number | null };
export type FilaSalon = { dia_semana: number; abierto?: boolean | null; apertura?: string | null; cierre?: string | null; pausa_inicio?: string | null; pausa_fin?: string | null };
export type FilaCierre = { fecha: string; motivo?: string | null };

/** Minutos desde la medianoche local. */
export type Tramo = { ini: number; fin: number };

export function unirTramos(tramos: Tramo[]): Tramo[] {
  const orden = tramos.filter((t) => t.fin > t.ini).sort((a, b) => a.ini - b.ini);
  const fuera: Tramo[] = [];
  for (const t of orden) {
    const u = fuera[fuera.length - 1];
    if (u && t.ini <= u.fin) u.fin = Math.max(u.fin, t.fin);
    else fuera.push({ ...t });
  }
  return fuera;
}

export function restarTramos(base: Tramo[], quitar: Tramo[]): Tramo[] {
  let resto = unirTramos(base);
  for (const q of unirTramos(quitar)) {
    resto = resto.flatMap((t) => {
      if (q.fin <= t.ini || q.ini >= t.fin) return [t];
      const trozos: Tramo[] = [];
      if (q.ini > t.ini) trozos.push({ ini: t.ini, fin: q.ini });
      if (q.fin < t.fin) trozos.push({ ini: q.fin, fin: t.fin });
      return trozos;
    });
  }
  return resto;
}

export const minutosDe = (tramos: Tramo[]): number => tramos.reduce((s, t) => s + t.fin - t.ini, 0);

export function turnosDelDia(horarios: FilaHorario[], profesionalId: string, diaSemana: number): Tramo[] {
  return horarios
    .filter((h) => h.profesional_id === profesionalId && h.dia_semana === diaSemana)
    .map((h) => ({ ini: horaAMin(h.hora_inicio), fin: horaAMin(h.hora_fin) }))
    .sort((a, b) => a.ini - b.ini);
}

/** Lo que un bloqueo ocupa de un dia. Con horas locales: un dia de cambio de hora no mide 1.440 min. */
export function tramoDelBloqueo(b: { inicio: string; fin: string }, fecha: Fecha): Tramo | null {
  const dia0 = deFecha(fecha).getTime();
  const dia1 = deFecha(sumarDias(fecha, 1)).getTime();
  const ini = new Date(b.inicio);
  const fin = new Date(b.fin);
  if (fin.getTime() <= dia0 || ini.getTime() >= dia1) return null;
  const t = {
    ini: ini.getTime() <= dia0 ? 0 : ini.getHours() * 60 + ini.getMinutes(),
    fin: fin.getTime() >= dia1 ? 1440 : fin.getHours() * 60 + fin.getMinutes(),
  };
  // El dia completo se guarda hasta las 23:59: ese minuto suelto no es un hueco.
  if (t.fin === 1439) t.fin = 1440;
  return t.fin > t.ini ? t : null;
}

export type Parcial = { tipo: string; tramo: Tramo; pendiente: boolean };
export type Choque = { tipo: 'cerrado' } | { tipo: 'fuera'; apertura: string; cierre: string };

export type EstadoDia =
  | { clase: 'trabaja'; turnos: Tramo[]; tramos: Tramo[]; parciales: Parcial[]; choque: Choque | null }
  | { clase: 'ausente'; tipo: string; hasta: Fecha; bloqueoId: string }
  | { clase: 'libra'; parciales: Parcial[] }
  | { clase: 'cerrado'; motivo: string | null }
  | { clase: 'sin_horario' }
  | { clase: 'inactiva' };

export type DatosDia = {
  horarios: FilaHorario[];
  bloqueos: FilaBloqueo[];
  cierres: FilaCierre[];
  salon: FilaSalon[];
};

const PRIORIDAD: Record<string, number> = { baja: 0, vacaciones: 1, formacion: 2, reunion: 3, descanso: 4, otro: 5 };
// En un dia sin turno, una ausencia cuenta si es de dia entero: unas vacaciones no se interrumpen el
// domingo, pero un recado de una hora en tu dia libre no te hace estar ausente.
const MINUTOS_DIA_ENTERO = 360;

export const salonDelDia = (salon: FilaSalon[], fecha: Fecha): FilaSalon | null =>
  salon.find((s) => s.dia_semana === diaSalon(fecha)) ?? null;

export function choqueConSalon(turnos: Tramo[], dia: FilaSalon | null): Choque | null {
  if (!dia || turnos.length === 0) return null;
  if (dia.abierto === false) return { tipo: 'cerrado' };
  const apertura = dia.apertura ?? '00:00';
  const cierre = dia.cierre ?? '23:59';
  const fuera = turnos.some((t) => t.ini < horaAMin(apertura) || t.fin > horaAMin(cierre));
  return fuera ? { tipo: 'fuera', apertura: apertura.slice(0, 5), cierre: cierre.slice(0, 5) } : null;
}

function ausenciaDelDia(profesionalId: string, fecha: Fecha, d: DatosDia) {
  const turnos = turnosDelDia(d.horarios, profesionalId, diaProfesional(fecha));
  const aus = d.bloqueos
    .filter((b) => b.profesional_id === profesionalId && esAusencia(b))
    .flatMap((b) => {
      const tramo = tramoDelBloqueo(b, fecha);
      return tramo ? [{ b, tramo, pendiente: esPendiente(b) }] : [];
    });
  const firmes = aus.filter((a) => !a.pendiente);
  const libres = restarTramos(turnos, firmes.map((a) => a.tramo));
  const peso = (t: Tramo) => (turnos.length ? minutosDe(turnos) - minutosDe(restarTramos(turnos, [t])) : t.fin - t.ini);
  const candidatas = turnos.length
    ? (libres.length === 0 ? firmes : [])
    : firmes.filter((a) => a.tramo.fin - a.tramo.ini >= MINUTOS_DIA_ENTERO);
  const principal = [...candidatas].sort((x, y) => peso(y.tramo) - peso(x.tramo) || (PRIORIDAD[x.b.tipo] ?? 9) - (PRIORIDAD[y.b.tipo] ?? 9))[0] ?? null;
  return { turnos, aus, libres, principal };
}

/** El ultimo dia que sigue fuera. Salta los dias que no le tocaba trabajar: unas vacaciones de lunes a sabado siguen el lunes. */
function ultimoDiaFuera(profesionalId: string, desde: Fecha, tipo: string, d: DatosDia): Fecha {
  let hasta = desde;
  let hueco = 0;
  for (let i = 1; i <= 120 && hueco <= 7; i += 1) {
    const f = sumarDias(desde, i);
    const { turnos, principal } = ausenciaDelDia(profesionalId, f, d);
    if (principal?.b.tipo === tipo) { hasta = f; hueco = 0; continue; }
    if (turnos.length > 0 && !d.cierres.some((c) => c.fecha === f)) break;
    hueco += 1;
  }
  return hasta;
}

export function estadoDelDia(persona: { id: string; activo: boolean }, fecha: Fecha, d: DatosDia): EstadoDia {
  if (!persona.activo) return { clase: 'inactiva' };
  const cierre = d.cierres.find((c) => c.fecha === fecha);
  if (cierre) return { clase: 'cerrado', motivo: cierre.motivo ?? null };

  const { turnos, aus, libres, principal } = ausenciaDelDia(persona.id, fecha, d);
  if (principal) {
    return { clase: 'ausente', tipo: principal.b.tipo, bloqueoId: principal.b.id, hasta: ultimoDiaFuera(persona.id, fecha, principal.b.tipo, d) };
  }
  const parciales = aus.map((a) => ({ tipo: a.b.tipo, tramo: a.tramo, pendiente: a.pendiente }));
  if (turnos.length > 0) {
    return { clase: 'trabaja', turnos, tramos: libres, parciales, choque: choqueConSalon(turnos, salonDelDia(d.salon, fecha)) };
  }
  const tieneHorario = d.horarios.some((h) => h.profesional_id === persona.id);
  return tieneHorario ? { clase: 'libra', parciales } : { clase: 'sin_horario' };
}

// ---------------------------------------------------------------------------
// Texto
// ---------------------------------------------------------------------------
/** 540 -> "9", 870 -> "14:30". */
export function horaCorta(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? String(h) : `${h}:${String(m).padStart(2, '0')}`;
}
export const tramoCorto = (t: Tramo): string => `${horaCorta(t.ini)}–${horaCorta(t.fin)}`;
/** "de 9 a 14 y de 15 a 20". */
export function tramosEnFrase(tramos: Tramo[]): string {
  const partes = tramos.map((t) => `de ${horaCorta(t.ini)} a ${horaCorta(t.fin)}`);
  if (partes.length < 2) return partes.join('');
  return `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`;
}

export function textoEstado(e: EstadoDia, ref: Fecha): string {
  switch (e.clase) {
    case 'trabaja': return mayuscula(tramosEnFrase(e.tramos));
    case 'ausente': return e.hasta > ref ? `${etiquetaAusencia(e.tipo)} hasta el ${textoDiaDesde(e.hasta, ref)}` : etiquetaAusencia(e.tipo);
    case 'libra': return 'Libra';
    case 'cerrado': return e.motivo ? local`Salón cerrado: ${e.motivo}` : local('Salón cerrado');
    case 'sin_horario': return 'Sin horario';
    case 'inactiva': return 'Inactiva';
  }
}

/** Lo que falta decir de un dia en que trabaja: una reunion a media manana, unas vacaciones que ha pedido. */
export function textoParciales(parciales: Parcial[]): string | null {
  if (parciales.length === 0) return null;
  return parciales.map((p) => {
    const nombre = etiquetaAusencia(p.tipo);
    if (p.pendiente) return `Ha pedido ${nombre.toLowerCase()}`;
    return p.tramo.fin - p.tramo.ini >= 1380 ? nombre : `${nombre} ${tramoCorto(p.tramo)}`;
  }).join(' · ');
}

// ---------------------------------------------------------------------------
// Horario semanal contra el salon
// ---------------------------------------------------------------------------
export type AvisoSalon = { dia: number; nombre: string; choque: Choque };

/** Dias de la plantilla de una persona que no cuadran con lo que abre el local. */
export function avisosDeHorario(horarios: FilaHorario[], profesionalId: string, salon: FilaSalon[]): AvisoSalon[] {
  return DIAS_LUNES_PRIMERO.flatMap((dia) => {
    const fila = salon.find((s) => s.dia_semana === profesionalASalon(dia)) ?? null;
    const choque = choqueConSalon(turnosDelDia(horarios, profesionalId, dia), fila);
    return choque ? [{ dia, nombre: mayuscula(NOMBRES_DIA[dia]), choque }] : [];
  });
}

export const textoAvisoSalon = (a: AvisoSalon): string =>
  a.choque.tipo === 'cerrado' ? local`${a.nombre}: el salón está cerrado` : `${a.nombre}: fuera de ${a.choque.apertura}–${a.choque.cierre}`;

// ---------------------------------------------------------------------------
// Semana del equipo
// ---------------------------------------------------------------------------
export type DiaSemana = { fecha: Fecha; estado: EstadoDia };
export type FilaSemana<P> = { persona: P; dias: DiaSemana[]; minutos: number };
export type ColumnaSemana = { fecha: Fecha; abierto: boolean; apertura: string | null; cierre: string | null; festivo: string | null; esFestivo: boolean; trabajan: number; fuera: number };

export function semanaDelEquipo<P extends { id: string; activo: boolean }>(personas: P[], dias: Fecha[], d: DatosDia): { filas: FilaSemana<P>[]; columnas: ColumnaSemana[] } {
  const filas = personas.map((persona) => {
    const celdas = dias.map((fecha) => ({ fecha, estado: estadoDelDia(persona, fecha, d) }));
    const minutos = celdas.reduce((s, c) => s + (c.estado.clase === 'trabaja' ? minutosDe(c.estado.tramos) : 0), 0);
    return { persona, dias: celdas, minutos };
  });
  const columnas = dias.map((fecha, i) => {
    const s = salonDelDia(d.salon, fecha);
    const cierre = d.cierres.find((c) => c.fecha === fecha);
    return {
      fecha,
      abierto: !cierre && s?.abierto !== false,
      apertura: s?.apertura ?? null,
      cierre: s?.cierre ?? null,
      festivo: cierre?.motivo ?? null,
      esFestivo: !!cierre,
      trabajan: filas.filter((f) => f.dias[i].estado.clase === 'trabaja').length,
      fuera: filas.filter((f) => f.dias[i].estado.clase === 'ausente').length,
    };
  });
  return { filas, columnas };
}
