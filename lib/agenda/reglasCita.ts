// Reglas de una cita: tiempos, duraciones, avisos y lo que arrastra al cambiar.
//
// Estaban escritas a mano dentro de DetalleCitaModal y NewCitaModal, y ya decian
// cosas distintas: el alta miraba bloqueos, cierre y horario, y el detalle solo
// horario y solape; el alta respetaba la duracion por profesional y al cambiar
// el servicio en el detalle se volvia a la del catalogo. Aqui hay una sola
// version, pura y con tests. La ocupacion real sigue delegando en
// `citaSolapaOcupacion` (regla unica de la casa, lib/utils/appointment.ts).
import { calcularCascada, construirUpdatesRetraso, type CitaTiempos } from '../retrasos.ts';
import { chocaActivaActiva, chocaSoloPorTraslado, fasesDe, type CitaRetraso } from '../retrasos.ts';
import { sigueViva } from '../constants.ts';
import {
  fasesDeOtras,
  mensajeSolape,
  ocupacionDe,
  veredictoSolape,
  type ModoSolapamiento,
  type Ocupacion,
} from './solapamiento.ts';
import { local } from '../negocio/local.ts';

export const MIN = 60_000;

export interface Tiempos {
  /** Trabajo antes del reposo. */
  activo: number;
  /** Reposo: el profesional queda libre. */
  espera: number;
  /** Trabajo despues del reposo. */
  activo2: number;
}

export interface Marcas {
  inicio: Date;
  finActiva: Date;
  finEspera: Date;
  fin: Date;
}

export interface CitaConMarcas {
  inicio: string;
  fin: string;
  fin_activa?: string | null;
  fin_espera?: string | null;
}

const minutosEntre = (a: string, b: string) =>
  Math.round((new Date(b).getTime() - new Date(a).getTime()) / MIN);

/**
 * Los tres tiempos de una cita ya guardada. Las citas importadas o sembradas
 * pueden traer fin_activa/fin_espera a NULL: entonces toda la cita es trabajo y
 * no hay reposo. Sin esta guarda, `new Date(null)` es 1970 y salian duraciones
 * de millones de minutos.
 */
export function tiemposDeCita(c: CitaConMarcas): Tiempos {
  const activo = c.fin_activa
    ? minutosEntre(c.inicio, c.fin_activa)
    : c.fin
      ? Math.max(5, minutosEntre(c.inicio, c.fin))
      : 30;
  const espera = c.fin_espera && c.fin_activa ? minutosEntre(c.fin_activa, c.fin_espera) : 0;
  const activo2 = c.fin && c.fin_espera ? Math.max(0, minutosEntre(c.fin_espera, c.fin)) : 0;
  return { activo, espera, activo2 };
}

export const totalMin = (t: Tiempos) => t.activo + t.espera + t.activo2;

export function marcasDesde(inicio: Date, t: Tiempos): Marcas {
  const finActiva = new Date(inicio.getTime() + t.activo * MIN);
  const finEspera = new Date(finActiva.getTime() + t.espera * MIN);
  const fin = new Date(finEspera.getTime() + t.activo2 * MIN);
  return { inicio, finActiva, finEspera, fin };
}

export interface ServicioTiempos {
  precio?: number | string | null;
  duracion_activa_min?: number | null;
  duracion_espera_min?: number | null;
  duracion_activa_extra_min?: number | null;
}

/** professional_service_overrides: lo que este profesional tarda y cobra. */
export interface OverrideProfesional {
  service_id?: string;
  professional_id?: string;
  activo?: boolean | null;
  precio?: number | string | null;
  duracion?: number | null;
  duracion_espera_min?: number | null;
  duracion_activa_extra_min?: number | null;
}

/** duraciones_profesional: el ajuste fino de duracion. */
export interface DuracionProfesional {
  duracion_activa_min?: number | null;
  duracion_espera_min?: number | null;
  duracion_activa_extra_min?: number | null;
}

/** La duracion que vale: override del profesional, ajuste fino y catalogo, por ese orden. */
export function tiemposEfectivos(
  servicio: ServicioTiempos | null | undefined,
  override?: OverrideProfesional | null,
  ajuste?: DuracionProfesional | null,
): Tiempos {
  return {
    activo: override?.duracion ?? ajuste?.duracion_activa_min ?? servicio?.duracion_activa_min ?? 30,
    espera: override?.duracion_espera_min ?? ajuste?.duracion_espera_min ?? servicio?.duracion_espera_min ?? 0,
    activo2:
      override?.duracion_activa_extra_min ??
      ajuste?.duracion_activa_extra_min ??
      servicio?.duracion_activa_extra_min ??
      0,
  };
}

export function precioEfectivo(
  servicio: ServicioTiempos | null | undefined,
  override?: OverrideProfesional | null,
): number {
  return Number(override?.precio ?? servicio?.precio ?? 0) || 0;
}

/** «45 min», «1 h», «1 h 15». */
export function textoDuracion(min: number): string {
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const resto = m % 60;
  return resto ? `${h} h ${resto}` : `${h} h`;
}

export function hhmm(d: Date | string): string {
  const f = typeof d === 'string' ? new Date(d) : d;
  return `${String(f.getHours()).padStart(2, '0')}:${String(f.getMinutes()).padStart(2, '0')}`;
}

/** Fecha local en AAAA-MM-DD, sin pasar por UTC. */
export function claveDia(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Une un dia y un «HH:MM» en una fecha local. */
export function fechaConHora(dia: Date, hora: string): Date {
  const [h, m] = hora.split(':').map(Number);
  const d = new Date(dia);
  d.setHours(h || 0, m || 0, 0, 0);
  return d;
}

const QUIMICOS = ['color', 'tinte', 'mechas', 'balayage', 'decolora', 'alisado', 'permanente'];
const CATEGORIAS_QUIMICAS = ['color', 'técnico', 'tecnico'];

/**
 * ¿Lleva quimica que pida prueba de alergia? No hay marca en el catalogo, asi que
 * se deduce del nombre: mejor preguntar de mas en un servicio dudoso que dejar
 * sin prueba una coloracion (CE 1223/2009).
 */
export function esServicioQuimico(nombre?: string | null, categoria?: string | null): boolean {
  const n = (nombre ?? '').toLowerCase();
  const c = (categoria ?? '').toLowerCase();
  return QUIMICOS.some((q) => n.includes(q)) || CATEGORIAS_QUIMICAS.some((q) => c.includes(q));
}

export interface CitaDia extends CitaConMarcas {
  id: string;
  profesional_id?: string | null;
  estado?: string | null;
  cliente_id?: string | null;
  servicio_id?: string | null;
  /** Cita a domicilio: el trayecto ocupa al profesional antes y despues. */
  traslado_antes_min?: number | null;
  traslado_despues_min?: number | null;
}

/**
 * Citas que aprovechan el reposo de esta: empiezan y acaban dentro. Es lo primero
 * que cambia respecto a una cita normal y hay que verlo al abrir la anfitriona.
 */
export function citasEnReposo<T extends CitaDia>(cita: CitaDia, delDia: T[]): T[] {
  if (!cita.fin_activa || !cita.fin_espera) return [];
  const ini = new Date(cita.fin_activa).getTime();
  const fin = new Date(cita.fin_espera).getTime();
  if (fin <= ini) return [];
  return delDia.filter(
    (c) =>
      c.id !== cita.id &&
      c.profesional_id === cita.profesional_id &&
      c.estado !== 'cancelada' &&
      new Date(c.inicio).getTime() >= ini &&
      new Date(c.fin).getTime() <= fin,
  );
}

/**
 * RN-AG-013. Si esta cita vive dentro del reposo de otra, su tiempo activo no
 * puede pasarse del final de ese reposo. NO es un aviso que se pueda saltar: no
 * es ocupacion de agenda sino la fisica de una cita anidada, y saltarselo dejaria
 * partida a la anfitriona.
 */
export function excedeReposoAnfitrion(
  citaId: string,
  profesionalId: string,
  inicio: Date,
  finActiva: Date,
  delDia: CitaDia[],
): boolean {
  const anfitriona = delDia.find(
    (c) =>
      c.id !== citaId &&
      c.profesional_id === profesionalId &&
      !!c.fin_activa &&
      !!c.fin_espera &&
      new Date(c.fin_activa) <= inicio &&
      new Date(c.fin_espera) > inicio,
  );
  return !!anfitriona && finActiva > new Date(anfitriona.fin_espera as string);
}

export interface BloqueoAgenda {
  id?: string;
  recurrencia?: string | null;
  recurrencia_padre_id?: string | null;
  profesional_id?: string | null;
  inicio: string;
  fin: string;
  tipo?: string | null;
  motivo?: string | null;
}

export interface ChequeoAgenda {
  nombreProf: string;
  /** Ajuste `solapamiento` del salon. */
  modo: ModoSolapamiento;
  /** « (servicio 2)» cuando se guardan varias a la vez. */
  sufijo?: string;
  /** Bloqueos del profesional. */
  bloqueos: BloqueoAgenda[];
  /** Citas que ocupan hueco ese dia. */
  citas: CitaDia[];
  profesionalId: string;
  /** La propia cita, al mover. */
  excluirId?: string;
  /** Texto de `validarHorarioLaboral`, o null si cabe. */
  errHorario?: string | null;
  /** Cita a domicilio: el trayecto de la que se coloca tambien ocupa. */
  traslado?: { antesMin: number; despuesMin: number } | null;
}

export interface ResultadoChequeo {
  /** Lo que una persona puede aceptar y seguir. */
  avisos: string[];
  /** Lo que el salon no permite: no hay «guardar igualmente». */
  rechazos: string[];
  /** La cita pisaria a otra: hay que guardarla con solape_forzado. */
  solapa: boolean;
  ocupacion: Ocupacion;
}

/**
 * Lo que hay que decir antes de guardar en esa hora.
 *
 * Fuera de horario, una ausencia o el cierre son AVISOS (peticiones 1 y 7 de
 * Jose): el salon decide en el momento. Lo de montar una cita sobre otra ya lo
 * decidio el salon en su ajuste `solapamiento`, y aqui solo se aplica. Se juntan
 * todos los motivos en una sola pregunta porque cuatro dialogos seguidos se
 * aceptan sin leer.
 */
export function chequearCandidata(marcas: Marcas, ctx: ChequeoAgenda): ResultadoChequeo {
  const avisos: string[] = [];
  const sufijo = ctx.sufijo ?? '';
  const antesMin = ctx.traslado?.antesMin ?? 0;
  const despuesMin = ctx.traslado?.despuesMin ?? 0;
  // Una ausencia que cae en el trayecto tambien impide ir: se mira el tramo entero.
  const iniMs = marcas.inicio.getTime() - antesMin * 60_000;
  const finMs = marcas.fin.getTime() + despuesMin * 60_000;

  const bloqueo = ctx.bloqueos.find(
    (b) =>
      (!b.profesional_id || b.profesional_id === ctx.profesionalId) &&
      new Date(b.inicio).getTime() < finMs &&
      new Date(b.fin).getTime() > iniMs,
  );
  if (bloqueo) {
    const que = bloqueo.motivo || etiquetaBloqueo(bloqueo.tipo);
    avisos.push(`${ctx.nombreProf} tiene una ausencia a esa hora${sufijo}: ${que}.`);
  }
  if (ctx.errHorario) {
    // `validarHorarioLaboral` ya empieza diciendo «Fuera del horario laboral».
    const turnos = ctx.errHorario.replace(/^Fuera del horario laboral\s*/i, '');
    avisos.push(`${ctx.nombreProf}${sufijo} está fuera de su horario${turnos ? ` ${turnos}` : ''}.`);
  }
  const candidata = fasesDe({
    id: '__candidata__',
    inicio: marcas.inicio.toISOString(),
    fin: marcas.fin.toISOString(),
    fin_activa: marcas.finActiva.toISOString(),
    fin_espera: marcas.finEspera.toISOString(),
    traslado_antes_min: antesMin,
    traslado_despues_min: despuesMin,
  } as CitaRetraso);
  const otras = fasesDeOtras(ctx.citas, ctx.profesionalId, ctx.excluirId);
  const ocupacion = ocupacionDe(candidata, otras);
  const veredicto = veredictoSolape(ctx.modo, ocupacion);
  let mensaje = mensajeSolape(ctx.modo, ocupacion, ctx.nombreProf, sufijo);
  // Si lo unico que choca es un trayecto, «ya tiene otra cita a esa hora» confunde: no la tiene.
  if (mensaje && ocupacion === 'encima' && otras.every((o) => !chocaActivaConTrabajo(candidata, o))) {
    mensaje = mensaje.replace(
      /^.*? a esa hora\./,
      `${ctx.nombreProf}${sufijo} va o vuelve de una cita a domicilio a esa hora.`,
    );
  }
  const rechazos: string[] = [];
  if (!veredicto.permitido && mensaje) (veredicto.forzable ? avisos : rechazos).push(mensaje);
  return { avisos, rechazos, solapa: veredicto.forzable, ocupacion };
}

/** Choca de verdad por trabajo, no solo por un trayecto. */
function chocaActivaConTrabajo(a: ReturnType<typeof fasesDe>, b: ReturnType<typeof fasesDe>): boolean {
  return chocaActivaActiva(a, b) && !chocaSoloPorTraslado(a, b);
}

export function avisoDeCierre(cierre?: { motivo?: string | null } | null): string | null {
  if (!cierre) return null;
  return local`El salón está cerrado ese día${cierre.motivo ? ` (${cierre.motivo})` : ''}.`;
}

const ETIQUETA_BLOQUEO: Record<string, string> = {
  vacaciones: 'Vacaciones',
  reunion: 'Reunión',
  baja: 'Baja',
  formacion: 'Formación',
  descanso: 'Descanso',
  reserva_temporal: 'Hueco reservado',
  otro: 'Ausencia',
};

export function etiquetaBloqueo(tipo?: string | null): string {
  return ETIQUETA_BLOQUEO[tipo ?? ''] ?? (tipo || 'Ausencia');
}

export interface ActualizacionTiempos {
  id: string;
  inicio: string;
  fin: string;
  fin_activa?: string;
  fin_espera?: string;
}

/**
 * Al cambiar el tiempo activo, lo que estaba dentro del reposo se mueve con el:
 * el reposo empieza antes o despues y lo que cabia dentro tiene que seguirle.
 */
export function desplazarAnidadas(
  cita: CitaDia,
  finActivaNueva: Date,
  delDia: CitaDia[],
  profesionalId: string,
): ActualizacionTiempos[] {
  const finOriginal = new Date(cita.fin);
  const finActiva = cita.fin_activa ? new Date(cita.fin_activa) : finOriginal;
  const finEspera = cita.fin_espera ? new Date(cita.fin_espera) : finOriginal;
  const delta = finActivaNueva.getTime() - finActiva.getTime();
  if (delta === 0) return [];
  const mover = (iso: string) => new Date(new Date(iso).getTime() + delta).toISOString();
  return delDia
    .filter(
      (c) =>
        c.profesional_id === profesionalId &&
        c.id !== cita.id &&
        sigueViva(c.estado) &&
        new Date(c.inicio) >= finActiva &&
        new Date(c.inicio) < finEspera,
    )
    .map((c) => ({
      id: c.id,
      inicio: mover(c.inicio),
      fin: mover(c.fin),
      ...(c.fin_activa ? { fin_activa: mover(c.fin_activa) } : {}),
      ...(c.fin_espera ? { fin_espera: mover(c.fin_espera) } : {}),
    }));
}

export interface PropuestaArrastre {
  /** Cuantos minutos se ha alargado la cita. */
  minutos: number;
  updates: ActualizacionTiempos[];
}

/**
 * Alargar una cita puede pisar a las siguientes. El nuevo fin es la barrera: la
 * cascada absorbe los huecos y se corta en la primera a la que no llega, asi que
 * alargar sin solapar con nadie no mueve nada. Lo cerrado no se arrastra.
 */
export function arrastreAlAlargar(
  cita: CitaDia,
  finNuevo: Date,
  delDia: CitaDia[],
  profesionalId: string,
): PropuestaArrastre | null {
  const finOriginal = new Date(cita.fin);
  const delayMs = finNuevo.getTime() - finOriginal.getTime();
  if (delayMs <= 0) return null;
  const posteriores = delDia.filter(
    (c) =>
      c.profesional_id === profesionalId &&
      c.id !== cita.id &&
      sigueViva(c.estado) &&
      new Date(c.inicio) >= finOriginal,
  );
  const propuesta = calcularCascada(
    posteriores.map((c) => ({ id: c.id, inicio: c.inicio, fin: c.fin })),
    finNuevo.getTime(),
  );
  if (propuesta.totalAfectadas === 0) return null;
  return {
    minutos: Math.round(delayMs / MIN),
    updates: construirUpdatesRetraso(propuesta, posteriores as CitaTiempos[]),
  };
}

export interface ConflictoCadena {
  anterior: { cita: CitaDia; minutos: number } | null;
  siguiente: { cita: CitaDia; minutos: number } | null;
}

/**
 * Un eslabon de la cadena pisa al de al lado: el anterior acaba despues de que
 * este empiece, o el siguiente empieza antes de que este acabe. Solo cuenta lo
 * que sigue en pie: un tramo cancelado no puede chocar con nada.
 */
export function conflictoEnCadena(
  cita: CitaDia & { orden_en_grupo?: number | null },
  hermanas: Array<CitaDia & { orden_en_grupo?: number | null }>,
): ConflictoCadena | null {
  const vivas = hermanas
    .filter((c) => c.estado !== 'cancelada' && c.estado !== 'no_presentada')
    .sort((a, b) => (a.orden_en_grupo ?? 0) - (b.orden_en_grupo ?? 0));
  const i = vivas.findIndex((c) => c.id === cita.id);
  if (i < 0 || vivas.length < 2) return null;
  const iniMs = new Date(cita.inicio).getTime();
  const finMs = new Date(cita.fin).getTime();
  const previa = vivas.slice(0, i).find((c) => new Date(c.fin).getTime() > iniMs);
  const posterior = vivas.slice(i + 1).find((c) => new Date(c.inicio).getTime() < finMs);
  if (!previa && !posterior) return null;
  return {
    anterior: previa
      ? { cita: previa, minutos: Math.round((new Date(previa.fin).getTime() - iniMs) / MIN) }
      : null,
    siguiente: posterior
      ? { cita: posterior, minutos: Math.round((finMs - new Date(posterior.inicio).getTime()) / MIN) }
      : null,
  };
}

/**
 * Mezcla a tres bandas. Con el inspector abierto la cita puede cambiar por debajo
 * (se arrastra en la agenda, otra persona la mueve): lo que esta persona ha tocado se
 * respeta y lo demas se pone al dia. Sin esto, guardar una nota devolveria la cita al
 * sitio en el que estaba cuando se abrio el panel.
 */
export function mezclarCambios<T extends object>(mio: T, base: T, remoto: T): T {
  const out = { ...mio };
  for (const k of Object.keys(remoto) as Array<keyof T>) {
    if (JSON.stringify(mio[k]) === JSON.stringify(base[k])) out[k] = remoto[k];
  }
  return out;
}

/** Dos valores de una cita son el mismo aunque la fecha venga escrita de otra forma. */
export function mismoValor(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a === 'string' && typeof b === 'string') {
    const [x, y] = [Date.parse(a), Date.parse(b)];
    if (ES_INSTANTE.test(a) && ES_INSTANTE.test(b) && x === y) return true;
  }
  return JSON.stringify(a) === JSON.stringify(b);
}

const ES_INSTANTE = /^\d{4}-\d{2}-\d{2}T/;

/** Linea para `descontar_consumo_formula`. */
export interface LineaConsumo {
  gramos: number;
  tono?: string;
  marca?: string;
}

const GRAMOS_POR_DEFECTO = 60;

/**
 * De lo que se escribio en la formula, lo que se descuenta del stock. «30g 7/0 +
 * 30g 8/1» son dos lineas. Si no hay gramos escritos se supone un bote de 60 g,
 * y por eso devuelve `estimado`: quien pulsa tiene que saber que ese numero no
 * lo ha puesto nadie.
 */
export function lineasConsumoFormula(
  tono: string,
  producto: string,
): { lineas: LineaConsumo[]; estimado: boolean } {
  const marca = producto.trim() || undefined;
  const coincidencias = [...tono.matchAll(/(\d+(?:[.,]\d+)?)\s*g(?:ramos?)?\s*([^,+]*)/gi)];
  if (coincidencias.length > 0) {
    return {
      estimado: false,
      lineas: coincidencias.map((m) => ({
        gramos: parseFloat(m[1].replace(',', '.')),
        tono: m[2]?.trim() || undefined,
        marca,
      })),
    };
  }
  return {
    estimado: true,
    lineas: [{ gramos: GRAMOS_POR_DEFECTO, tono: tono.trim() || undefined, marca }],
  };
}

/** La ficha tecnica trae gramos sueltos; en la cita la formula es una frase. */
export function tonoDesdeFicha(
  formula: unknown,
  oxidanteVolumen?: number | string | null,
): string {
  let tono = '';
  if (Array.isArray(formula)) {
    tono = formula
      .map((it: { gramos?: number; numero?: string; tono?: string }) =>
        `${it.gramos || ''}g ${it.numero || it.tono || ''}`.trim(),
      )
      .filter(Boolean)
      .join(' + ');
  }
  if (oxidanteVolumen) tono += `${tono ? ' + ' : ''}${oxidanteVolumen} vol`;
  return tono;
}
