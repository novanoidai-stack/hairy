// "Organizar mi agenda" (Sesion 5, PLAN-IA-CHISPA-V2-REDISENO.md).
//
// Analizador DETERMINISTA del dia de un negocio: por cada profesional detecta
// el problema MAS urgente (retraso real > solape de datos > hueco/reposo
// compactable) y calcula su arreglo de un clic reutilizando las mismas
// primitivas de fase de lib/retrasos.ts (nunca solapa activa-activa; siempre
// desplazamientos puros que mueven juntas las 4 marcas inicio/fin/fin_activa/
// fin_espera). PURO: no toca BD ni UI.
//
// Saca 'optimizar_agenda' del monopolio del chatbot: antes esa logica solo
// existia como criterio libre del LLM (tool 'optimizar_agenda' del edge, sin
// ningun calculo determinista detras). Este modulo es el que usa el boton de
// Agenda; el chatbot puede seguir usando su propio criterio (no es obligatorio
// unificarlo, PLAN-IA-CHISPA-V2-REDISENO.md Sesion 5 punto 2 lo deja opcional).
//
// Prioridad por profesional (para no proponer dos arreglos que se pisen sobre
// la misma cita): 1) retraso activo, 2) solape de datos, 3) huecos/reposo.
// Si hay un retraso o un solape, no se buscan huecos ese profesional en esta
// pasada: se vuelve a pulsar el boton tras aplicar para ver lo que quede.

// Extensiones .ts explicitas: este modulo es puro y se ejecuta tanto bajo el
// bundler de la app (Metro, resolucion "bundler" de TS 5) como bajo
// `deno test` (Deno exige especificadores de modulo completos).
import {
  type CitaRetraso,
  type UpdateRetraso,
  type EstrategiaRetraso,
  type Fases,
  type CandidatoReasignacion,
  calcularEstrategiasRetraso,
  calcularEstrategiasSolape,
  fasesDe,
  chocaActivaActiva,
  reubicar,
  toUpdate,
  buscarHueco,
  hayColision,
  ventanasActivas,
} from './retrasos.ts';
import {
  HORARIO_APERTURA,
  HORARIO_CIERRE,
  AGENDA_MAX_ADELANTO_MIN_DEFAULT,
  AGENDA_MARGEN_REACCION_MIN_DEFAULT,
  AGENDA_UMBRAL_HUECO_MIN_DEFAULT,
} from './constants.ts';
import { voz } from './negocio/voz.ts';

const MIN = 60000;
// Exportados (Fase 4): agenda-optimizador los inyecta en el system prompt del
// LLM para que la IA razone con la LÓGICA PURA del motor, no con números de
// memoria. Si estos umbrales cambian, el prompt cambia con ellos.
export const UMBRAL_RETRASO_MIN = 10; // por debajo, no merece abrir el flujo de retraso
export const MAX_RETRASO_MIN = 240; // citas "olvidadas" de hace horas no cuentan como retraso activo
// Re-export por compatibilidad: el default vive en constants.ts junto al techo de adelanto,
// porque los dos son ajustes de salon (claves agendaUmbralHuecoMin / agendaMaxAdelantoMin).
export const UMBRAL_HUECO_MIN_DEFAULT = AGENDA_UMBRAL_HUECO_MIN_DEFAULT;

export type TipoProblemaAgenda =
  | 'retraso'
  | 'solape'
  | 'hueco_muerto'
  | 'reposo_desaprovechado'
  // Hueco INTERIOR (entre dos citas) que ninguna cita del dia puede tapar
  // adelantandose. No tiene arreglo de un clic: es un aviso para ofrecerlo a la
  // lista de espera. Antes este caso no generaba ningun problema y por eso "el
  // organizador no avisaba de los huecos".
  | 'hueco_vacio'
  // Cita confirmada/pendiente que cae FUERA de la jornada del profesional
  // (fuera de sus tramos de horarios_profesional) o DENTRO de un bloqueo
  // (vacaciones/descanso/baja) o en un dia cerrado por cierres_negocio. Es la
  // queja mas frecuente: "no avisa de que hay una cita en un tramo en el que el
  // trabajador no trabaja". Aunque la cita se creara ANTES de que se pusiera el
  // bloqueo, hay que avisar para poder reubicarla o avisar al cliente.
  | 'fuera_jornada'
  // --- Detectores Fase 4 (ago-2026): "que detecte absolutamente cualquier
  //     cosa". Todos informativos (estrategias: []) y activados con
  //     AnalisisAgendaOpts.detectarAvisos para no cambiar el contrato de los
  //     consumidores historicos (badge, useAvisos, vigilar-agenda). ---
  // Cita pendiente que empieza en menos de 24 h y nadie la ha confirmado.
  | 'sin_confirmar'
  // Cliente con historial de no_presentada (en el buffer de citas recibido) con
  // una cita proxima: avisar para que el salon confirme o pida senal.
  | 'no_show_riesgo'
  // Profesional con jornada configurada ese dia (horarios_profesional) y CERO
  // citas: capacidad desaprovechada. Solo se emite si hay horario explicito
  // (sin el, no sabemos si ese dia le toca trabajar o no).
  | 'jornada_sin_cubrir'
  // El salon no tiene negocio_horarios configurados y el analisis esta usando
  // el horario global de respaldo: las propuestas pueden no cuadrar con la
  // realidad. Solo con detectarAvisos + avisoConfigFaltante.
  | 'config_faltante';

// Cita de entrada: lo que ya pide CitaRetraso (fases + cliente/telefono/servicio
// para las tarjetas) mas lo que este modulo necesita para agrupar y filtrar.
// grupoId (heredado de CitaRetraso) = cadena multiprofesional (grupo_id en
// BD): nunca se propone mover sola una cita encadenada (rompería la
// continuidad con el resto de la cadena).
export interface CitaOrganizar extends CitaRetraso {
  profesional_id: string;
  estado: string;
  categoriaMinima?: string | null;
}

// Tramo de la rejilla al que apunta un problema. Lo consume el modo "Enseñamelo"
// de la agenda para resaltar la zona exacta en la columna del profesional.
export interface ZonaProblema {
  profesionalId: string;
  desde: string; // ISO
  hasta: string; // ISO
}

export interface ProblemaAgenda {
  id: string;
  tipo: TipoProblemaAgenda;
  profesionalId: string;
  profesionalNombre: string;
  titulo: string;
  descripcion: string;
  citaIds: string[];
  // Opciones aplicables; estrategias[0] es la recomendada/unica. El tipo
  // 'retraso' puede traer varias (cascada/hueco/reposo/pedir), igual que el
  // picker de retraso de una sola cita. OJO: 'hueco_vacio' viene con la lista
  // VACIA (es informativo, no hay nada que aplicar) — quien lo pinte debe
  // tolerar estrategias.length === 0.
  estrategias: EstrategiaRetraso[];
  // Solo tipo 'retraso': minutos de retraso detectados (para reutilizar
  // RetrasoEstrategiasModal, que los muestra en su cabecera).
  minutos?: number;
  // Donde mirar en la rejilla: el DESTINO de la accion (el hueco que se tapa),
  // no la posicion actual de la cita. Siempre presente.
  zona: ZonaProblema;
  // Solo cuando la accion mueve una cita: de donde sale. Permite pintar la cita
  // de origen y una flecha hacia el destino ("mueve ESTA hasta AQUI"), que es lo
  // que hace entendible el resalte.
  zonaOrigen?: ZonaProblema;
  // Etiqueta corta e imperativa para pintar sobre la zona ("Adelantar a 14:30").
  // El titulo ('Hueco muerto') describe el problema; esto describe la ACCION.
  accionCorta: string;
  // Por que esa hora y no otra. El tope de adelanto y la ganancia minima son
  // ajustes del salon, y sin explicarlos la propuesta parece arbitraria.
  porQue?: string;
  // Fecha (YYYY-MM-DD, hora local del salon) del dia al que pertenece el
  // problema. Lo rellena analizarAgendaRango al recorrer varios dias; con un
  // solo dia (analizarAgendaDia) queda vacio y se asume "el dia analizado".
  // Lo usa el panel multídia para agrupar ("Martes 12 · 3 problemas") y el
  // boton "Enséñamelo" para navegar la rejilla al dia correcto.
  fechaDia?: string;
}

// --- Prioridad: por donde empezar cuando hay varios problemas a la vez ---
//
// Un dia cargado saca diez avisos y, pintados todos igual, la agenda se
// emborrona y no se sabe cual duele mas. Esto los ordena por lo que le cuesta
// al salon si no se toca nada:
//
//   1. Solape: dos clientas a la misma hora con la misma persona. Se rompe hoy.
//   1b. Fuera de jornada: cita colocada en un tramo en el que el profesional no
//       trabaja (o esta de vacaciones/baja). Casi tan urgente como un solape:
//       hay que reubicarla o avisar al cliente.
//   2. Retraso: la cadena se va detras; cuanto mas retraso, mas urgente.
//   3. Hueco muerto / reposo desaprovechado: dinero parado que se puede
//      recuperar adelantando a alguien.
//   4. Hueco vacio: solo informativo (nada que aplicar de un clic).
//
// Dentro de cada grupo manda el tamaño (minutos de retraso o de hueco), asi que
// un retraso de 40' pesa mas que uno de 5'.
// Exportado: mismo motivo que UMBRAL_RETRASO_MIN (el prompt del LLM lo cita).
export const PESO_TIPO: Record<TipoProblemaAgenda, number> = {
  solape: 4000,
  // Fuera de jornada: pesa CASI como un solape. Es una cita mal puesta que ya
  // esta comprometida con la clienta: hay que reubicarla o avisar cuanto antes.
  fuera_jornada: 3800,
  retraso: 3000,
  hueco_muerto: 2000,
  reposo_desaprovechado: 1800,
  hueco_vacio: 1000,
  // Fase 4: los avisos suaves pesan MENOS que un hueco vacio: no hay que hacer
  // nada urgente con ellos, solo enterarse.
  no_show_riesgo: 950,
  sin_confirmar: 900,
  jornada_sin_cubrir: 500,
  config_faltante: 400,
};

export function prioridadProblema(p: ProblemaAgenda): number {
  const base = PESO_TIPO[p.tipo] ?? 0;
  let magnitud = p.minutos ?? 0;
  if (!magnitud && p.zona) {
    const dur =
      (new Date(p.zona.hasta).getTime() - new Date(p.zona.desde).getTime()) / 60000;
    magnitud = Number.isFinite(dur) && dur > 0 ? dur : 0;
  }
  // Se recorta a 240' para que un hueco enorme no adelante a un solape.
  return base + Math.min(240, Math.round(magnitud));
}

// Copia ordenada de mas urgente a menos. A igualdad de peso, manda la hora:
// lo que pasa antes se atiende antes.
export function ordenarPorPrioridad(problemas: ProblemaAgenda[]): ProblemaAgenda[] {
  return problemas.slice().sort((a, b) => {
    const d = prioridadProblema(b) - prioridadProblema(a);
    if (d !== 0) return d;
    return new Date(a.zona.desde).getTime() - new Date(b.zona.desde).getTime();
  });
}

function zona(profesionalId: string, desdeMs: number, hastaMs: number): ZonaProblema {
  return {
    profesionalId,
    desde: new Date(desdeMs).toISOString(),
    hasta: new Date(hastaMs).toISOString(),
  };
}

// --- Adaptador de la fila cruda de `citas` a la entrada del analizador. ---
// Vive aqui (y no en el panel) porque hay DOS consumidores: el panel
// "Organizar mi agenda" y el contador/resalte de la propia rejilla. Duplicar el
// mapeo llevaba a que el badge y el panel contasen cosas distintas.
export interface CitaCrudaAnalisis {
  id: string;
  inicio: string;
  fin: string;
  fin_activa?: string | null;
  fin_espera?: string | null;
  estado: string;
  profesional_id: string;
  servicio_id?: string | null;
  cliente_id?: string | null;
  grupo_id?: string | null;
}

export function prepararCitas(
  citas: CitaCrudaAnalisis[],
  clientes: { id: string; nombre: string; telefono?: string | null }[],
  servicios: { id: string; nombre: string; categoria_minima?: string | null; duracion_minima_min?: number | null }[],
): CitaOrganizar[] {
  const porCliente = new Map(clientes.map((c) => [c.id, c]));
  const porServicio = new Map(servicios.map((s) => [s.id, s]));
  return citas.map((c) => {
    const cliente = c.cliente_id ? porCliente.get(c.cliente_id) : undefined;
    const servicio = c.servicio_id ? porServicio.get(c.servicio_id) : undefined;
    return {
      id: c.id,
      inicio: c.inicio,
      fin: c.fin,
      fin_activa: c.fin_activa,
      fin_espera: c.fin_espera,
      estado: c.estado,
      profesional_id: c.profesional_id,
      grupoId: c.grupo_id ?? null,
      cliente: cliente?.nombre ?? null,
      telefono: cliente?.telefono ?? null,
      servicio: servicio?.nombre ?? null,
      categoriaMinima: servicio?.categoria_minima ?? null,
      duracionMinimaMin: servicio?.duracion_minima_min ?? null,
    };
  });
}

// Bloqueo tal cual viene de la tabla bloqueos_profesional (no hace falta filtrarlos al dia:
// uno que no intersecta el dia nunca choca con un slot de ese dia).
export interface BloqueoOrganizar {
  profesional_id: string;
  inicio: string;
  fin: string;
}

// Fila cruda de negocio_horarios. OJO: dia_semana es 0 = LUNES ... 6 = DOMINGO (ver DAY_LABELS
// en configuracion.web.tsx), mientras que Date.getDay() es 0 = domingo. De ahi el (+6) % 7.
export interface HorarioNegocio {
  dia_semana: number;
  abierto: boolean;
  apertura: string | null; // 'HH:MM' o 'HH:MM:SS'
  cierre: string | null;
}

// Fila de cierres_negocio: fecha (date) en la que el salon entero esta cerrado
// (festivo / vacaciones colectivas). A diferencia de bloqueos_profesional (por
// trabajador), este cierra el dia para todos. El portal ya lo respeta; la
// agenda interna solo lo pintaba. Ahora el organizador tambien lo tiene en
// cuenta: si la fecha esta en cierres, ventanaDelDia devuelve jornada vacia.
export interface CierreNegocio {
  fecha: string; // 'YYYY-MM-DD'
  motivo?: string | null;
}

export interface JornadaDia {
  aperturaMs: number;
  cierreMs: number;
}

// Fila de horarios_profesional. Un profesional puede tener varios turnos el
// mismo dia (turno 1 = mañana, turno 2 = tarde); el hueco ENTRE turnos es la
// pausa de comida, y por eso no hace falta modelarla aparte.
//
// TRAMPA: dia_semana aqui es 0=DOMINGO (extract(dow) de Postgres, igual que
// getDay() de JS), mientras que negocio_horarios usa 0=LUNES. Por eso
// ventanaDelDia hace (getDay()+6)%7 y esta funcion NO. Verificado contra datos
// reales: el 2026-08-09 (domingo) disponibilidad_publica devuelve 0 huecos y
// ningun profesional del demo tiene fila dia_semana=0.
export interface HorarioProfesional {
  profesional_id: string;
  dia_semana: number;
  hora_inicio: string; // 'HH:MM' o 'HH:MM:SS'
  hora_fin: string;
  turno?: number;
}

// Tramo trabajable del dia. Una cita solo puede colocarse dentro de UNO.
export interface TramoJornada {
  desdeMs: number;
  hastaMs: number;
}

export interface AnalisisAgendaOpts {
  // El salon no marca llegadas ni cierra citas: una cita que ya deberia haber acabado no
  // dice nada, porque nadie la iba a cerrar. Sin esto todo lo pasado salia como retraso.
  sinRetrasos?: boolean;
  ahoraMs?: number;
  // Dia que se esta MIRANDO en la agenda (cualquier instante dentro de el).
  // Por defecto, el dia de ahoraMs. Sin esto el analisis solo veia HOY y el
  // contador de problemas no cuadraba con la pantalla al cambiar de fecha.
  diaMs?: number;
  umbralHuecoMin?: number;
  bloqueos?: BloqueoOrganizar[];
  horarios?: HorarioNegocio[];
  // Jornada propia de cada profesional. Sin esto, el analisis usaba la ventana
  // del SALON para todos y podia proponer adelantar una cita a una hora en la
  // que ese profesional no trabaja.
  horariosProfesional?: HorarioProfesional[];
  // Cierres del salon (cierres_negocio: festivos / cierre completo). Una fecha
  // cerrada aqui produce jornada vacia: no se proponen huecos y toda cita de
  // ese dia queda marcada como fuera_jornada. Antes el organizador ignoraba
  // esta tabla por completo.
  cierres?: CierreNegocio[];
  // Techo de adelanto en minutos (ajuste del salon). Default: AGENDA_MAX_ADELANTO_MIN_DEFAULT.
  maxAdelantoMin?: number;
  // Margen minimo entre AHORA y la hora nueva: lo que la clienta necesita para
  // enterarse y contestar. Es el limite que de verdad manda; el techo de
  // adelanto queda como red de seguridad. 0 lo desactiva.
  margenReaccionMin?: number;
  // Fase 4: activa los detectores de avisos suaves (sin_confirmar,
  // no_show_riesgo, jornada_sin_cubrir, config_faltante). Los consumidores
  // historicos (badge, useAvisos, vigilar-agenda) no lo pasan y siguen viendo
  // exactamente lo mismo que antes.
  detectarAvisos?: boolean;
  // Fase 4: ventana (h) dentro de la cual una cita 'pendiente' que empieza
  // genera el aviso sin_confirmar. Default 24.
  ventanaSinConfirmarH?: number;
  // Fase 4: numero de no_presentadas previas del mismo cliente que activan el
  // aviso no_show_riesgo. Default 1.
  umbralNoShow?: number;
}

// 'HH:MM' o 'HH:MM:SS' -> ms sobre la fecha de referencia (hora local del salon).
function horaSobreFecha(fechaRefIso: string, hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  const d = new Date(fechaRefIso);
  d.setHours(h, min, 0, 0);
  return d.getTime();
}

// Ventana [apertura, cierre] del dia.
// - Si la fecha esta en cierres (festivo / cierre del salon) -> jornada VACIA
//   (apertura = cierre). Asi no se proponen huecos y detectarFueraJornada marca
//   todas las citas del dia. Antes el organizador ignoraba cierres_negocio.
// - Fallback a las constantes globales cuando no hay horario util: sin fila,
//   campos a NULL, formato invalido o cierre <= apertura. La excepcion sigue
//   siendo abierto=false: mejor reorganizar que no ofrecer nada, porque una
//   apertura excepcional no debe dejar mudo al organizador (ver test
//   'jornada: abierto=false con citas ese dia cae al fallback y sigue habiendo
//   estrategias'). Un cierre EXPLICITO en cierres_negocio si bloquea.
export function ventanaDelDia(fechaRefIso: string, horarios?: HorarioNegocio[], cierres?: CierreNegocio[]): JornadaDia {
  const fechaYmd = fechaRefIso.substring(0, 10);
  if (cierres && cierres.some((c) => c.fecha === fechaYmd)) {
    // Dia cerrado por el salon: jornada vacia (apertura == cierre). Todas las
    // citas de ese dia quedaran como fuera_jornada, y no se propone ningun
    // hueco (no tiene sentido compactar en un dia que no se trabaja).
    const t = new Date(fechaRefIso);
    t.setHours(0, 0, 0, 0);
    return { aperturaMs: t.getTime(), cierreMs: t.getTime() };
  }
  const porDefecto = (): JornadaDia => {
    const a = new Date(fechaRefIso);
    a.setHours(HORARIO_APERTURA.horas, HORARIO_APERTURA.minutos, 0, 0);
    const c = new Date(fechaRefIso);
    c.setHours(HORARIO_CIERRE.horas, HORARIO_CIERRE.minutos, 0, 0);
    return { aperturaMs: a.getTime(), cierreMs: c.getTime() };
  };
  if (!horarios || horarios.length === 0) return porDefecto();
  const dia = (new Date(fechaRefIso).getDay() + 6) % 7; // JS 0=domingo -> tabla 0=lunes
  const fila = horarios.find((h) => h.dia_semana === dia);
  if (!fila || !fila.abierto || !fila.apertura || !fila.cierre) return porDefecto();
  const aperturaMs = horaSobreFecha(fechaRefIso, fila.apertura);
  const cierreMs = horaSobreFecha(fechaRefIso, fila.cierre);
  if (aperturaMs == null || cierreMs == null || cierreMs <= aperturaMs) return porDefecto();
  return { aperturaMs, cierreMs };
}

// ¿La fecha (ISO) del dia analizado esta cerrada por cierres_negocio?
export function esCierreDelDia(fechaRefIso: string, cierres?: CierreNegocio[]): boolean {
  if (!cierres || cierres.length === 0) return false;
  const fechaYmd = fechaRefIso.substring(0, 10);
  return cierres.some((c) => c.fecha === fechaYmd);
}

// Tramos trabajables de UN profesional en el dia de fechaRefIso.
// Sin filas para ese profesional y ese dia, se cae a la ventana del salon: no
// se inventa un horario que nadie configuro, y el comportamiento es el de antes.
export function tramosDelProfesional(
  fechaRefIso: string,
  profesionalId: string,
  horariosProf: HorarioProfesional[] | undefined,
  respaldo: JornadaDia,
): TramoJornada[] {
  if (!horariosProf || horariosProf.length === 0) return [{ desdeMs: respaldo.aperturaMs, hastaMs: respaldo.cierreMs }];
  // getDay() TAL CUAL: esta tabla es 0=domingo. No usar (getDay()+6)%7.
  const dow = new Date(fechaRefIso).getDay();
  const filas = horariosProf.filter((h) => h.profesional_id === profesionalId && h.dia_semana === dow);
  if (filas.length === 0) return [{ desdeMs: respaldo.aperturaMs, hastaMs: respaldo.cierreMs }];

  const tramos: TramoJornada[] = [];
  for (const f of filas) {
    const desdeMs = horaSobreFecha(fechaRefIso, f.hora_inicio);
    const hastaMs = horaSobreFecha(fechaRefIso, f.hora_fin);
    if (desdeMs == null || hastaMs == null || hastaMs <= desdeMs) continue;
    tramos.push({ desdeMs, hastaMs });
  }
  if (tramos.length === 0) return [{ desdeMs: respaldo.aperturaMs, hastaMs: respaldo.cierreMs }];
  return tramos.sort((a, b) => a.desdeMs - b.desdeMs);
}

// Primer hueco valido DENTRO de los tramos del profesional. Se llama a
// buscarHueco una vez por tramo en vez de cambiar su contrato: asi un hueco
// nunca cae fuera de la jornada ni a caballo entre dos turnos (la comida).
function buscarHuecoEnTramos(
  propia: Fases,
  obstaculos: Fases[],
  desdeMs: number,
  hastaMs: number,
  tramos: TramoJornada[],
  soloReposo: boolean,
): number | null {
  for (const t of tramos) {
    const ini = Math.max(desdeMs, t.desdeMs);
    const fin = Math.min(hastaMs, t.hastaMs);
    if (fin <= ini) continue;
    const slot = buscarHueco(propia, obstaculos, ini, fin, soloReposo);
    if (slot != null) return slot;
  }
  return null;
}

function esMismoDiaLocal(iso: string, refMs: number): boolean {
  const a = new Date(iso);
  const b = new Date(refMs);
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** «35 min», «1 h», «2 h 15 min». En minutos a secas, 354 no le dice nada a nadie. */
export function duracionTexto(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

function fmtHora(iso: string): string {
  return new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
}

function fmtFechaHora(iso: string): string {
  const d = new Date(iso);
  const dia = d.toLocaleDateString('es-ES', { weekday: 'long' });
  const fecha = d.getDate();
  const time = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  // ej: "el martes 14 a las 10:30"
  return `el ${dia} ${fecha} a las ${time}`;
}

// --- 1) Retraso real: TODAS las citas activas (pendiente/confirmada) que ya
//        deberian haber acabado (fin_activa/fin < ahora) y siguen abiertas.
//        Antes solo se reportaba la mas antigua y el resto de retrasos del
//        profesional quedaban invisibles hasta aplicar el primero ("el
//        organizador no veia la segunda cita retrasada"). Tope de 3 por pasada
//        para no empapar la tarjeta, y se saltan las citas ya comprometidas por
//        otro arreglo de esta misma pasada. ---
function detectarRetrasos(
  citasProf: CitaOrganizar[],
  ahoraMs: number,
  cierreMs: number,
  aperturaMs: number,
  maxAdelantoMs: number,
  excluirIds: Set<string>,
): ProblemaAgenda[] {
  const candidatas = citasProf
    .filter((c) => +new Date(c.inicio) <= ahoraMs && !excluirIds.has(c.id))
    .map((c) => ({ c, retrasoMin: (ahoraMs - +new Date(c.fin_activa || c.fin)) / MIN }))
    .filter((x) => x.retrasoMin >= UMBRAL_RETRASO_MIN && x.retrasoMin <= MAX_RETRASO_MIN)
    .sort((a, b) => +new Date(a.c.inicio) - +new Date(b.c.inicio));

  const problemas: ProblemaAgenda[] = [];
  const comprometidas = new Set<string>(excluirIds);
  for (const candidata of candidatas.slice(0, 3)) {
    const minutos = Math.max(5, Math.round(candidata.retrasoMin / 5) * 5);
    const estrategias = calcularEstrategiasRetraso(citasProf, candidata.c.id, minutos, { cierreMs, aperturaMs, maxAdelantoMs });
    if (estrategias.length === 0) continue; // algun hueco ya absorbe el retraso: nada que reorganizar

    const citaIds = new Set<string>([candidata.c.id]);
    estrategias.forEach((e) => e.updates.forEach((u) => citaIds.add(u.id)));
    // Si este arreglo toca citas ya comprometidas por otro retraso de esta
    // pasada, no lo proponemos: dos ordenes contradictorias sobre la misma cita.
    let choca = false;
    for (const id of citaIds) if (comprometidas.has(id)) { choca = true; break; }
    if (choca) continue;
    citaIds.forEach((id) => comprometidas.add(id));

    problemas.push({
      id: `retraso:${candidata.c.id}`,
      tipo: 'retraso',
      profesionalId: candidata.c.profesional_id,
      profesionalNombre: '',
      titulo: `Retraso de ${minutos} min`,
      descripcion: `${candidata.c.cliente ?? voz('La clienta', 'El cliente')} deberia haber terminado ${fmtFechaHora(candidata.c.fin_activa || candidata.c.fin)} y la cita sigue abierta.`,
      citaIds: Array.from(citaIds),
      estrategias,
      minutos,
      zona: zona(candidata.c.profesional_id, +new Date(candidata.c.inicio), +new Date(candidata.c.fin)),
      accionCorta: `Va ${minutos} min tarde`,
      porQue: `Se cuenta como retraso a partir de ${UMBRAL_RETRASO_MIN} min de desfase y hasta ${MAX_RETRASO_MIN / 60} h (más allá se da por olvidada, no por retrasada).`,
    });
  }
  return problemas;
}

// --- 2) Solape activa-activa: estado inconsistente (no deberia ocurrir, pero si
//        aparece hay que poder arreglarlo desde aqui). Por cada par que choca, la
//        que empieza antes es la 'fija' y la de despues la 'intrusa'; delega en
//        calcularEstrategiasSolape las multiples formas de resolverlo. ---
function detectarSolapes(
  citasProf: CitaOrganizar[],
  ahoraMs: number,
  cierreMs: number,
  candidatos: CandidatoReasignacion[],
  aperturaMs: number,
  maxAdelantoMs: number,
): ProblemaAgenda[] {
  const problemas: ProblemaAgenda[] = [];
  const resueltas = new Set<string>();
  const fases = citasProf.map(fasesDe);

  for (let i = 0; i < citasProf.length; i++) {
    for (let j = i + 1; j < citasProf.length; j++) {
      if (resueltas.has(citasProf[i].id) || resueltas.has(citasProf[j].id)) continue;
      if (!chocaActivaActiva(fases[i], fases[j])) continue;

      const [fijaIdx, intrusaIdx] = fases[i].ini <= fases[j].ini ? [i, j] : [j, i];
      const fija = citasProf[fijaIdx];
      const intrusa = citasProf[intrusaIdx];

      const estrategias = calcularEstrategiasSolape(citasProf, intrusa.id, fija.id, {
        cierreMs,
        ahoraMs,
        aperturaMs,
        maxAdelantoMs,
        reasignacion: { categoriaMinima: intrusa.categoriaMinima ?? null, candidatos },
      });
      if (estrategias.length === 0) continue;

      resueltas.add(intrusa.id);
      problemas.push({
        id: `solape:${intrusa.id}`,
        tipo: 'solape',
        profesionalId: intrusa.profesional_id,
        profesionalNombre: '',
        titulo: 'Dos citas se solapan',
        descripcion: `${intrusa.cliente ?? 'Una cita'} choca con ${fija.cliente ?? 'otra cita'}. Hay ${estrategias.length} forma${estrategias.length > 1 ? 's' : ''} de resolverlo.`,
        citaIds: [intrusa.id, fija.id],
        estrategias,
        // La zona cubre las dos citas: el resalte tiene que dejar ver el choque.
        zona: zona(
          intrusa.profesional_id,
          Math.min(fases[fijaIdx].ini, fases[intrusaIdx].ini),
          Math.max(fases[fijaIdx].fin, fases[intrusaIdx].fin),
        ),
        accionCorta: 'Aquí chocan dos citas',
        porQue: 'Solo cuenta como choque cuando se pisan dos ratos de trabajo: una cita encajada en el reposo de otra es válida.',
      });
    }
  }
  return problemas;
}

// --- 3) Huecos muertos / reposo desaprovechado: compacta citas FUTURAS (no
//        empezadas, sin cadena multiprofesional) al primer hueco valido mas
//        temprano. Pasada secuencial: cada decision se usa como obstaculo de
//        la siguiente, para no proponer dos citas al mismo hueco. Siempre se
//        calcula contra el estado REAL (nunca asume que otra propuesta de
//        esta misma lista ya se aplico), asi que cada tarjeta es segura de
//        aplicar por separado. ---
function detectarHuecos(
  citasProf: CitaOrganizar[],
  ahoraMs: number,
  cierreMs: number,
  umbralMs: number,
  aperturaMs: number,
  maxAdelantoMs: number,
  // Margen minimo entre ahora y la hora nueva (tiempo de reaccion de la clienta).
  margenReaccionMs: number,
  // Tramos trabajables del profesional (turnos). Un hueco nunca puede caer
  // fuera de ellos ni a caballo entre dos (la pausa de comida).
  tramos: TramoJornada[],
  // Citas ya comprometidas por un arreglo de retraso o de solape en esta misma
  // pasada: moverlas otra vez daria dos propuestas contradictorias sobre la
  // misma cita. Antes esto se evitaba saltandose ENTERA la busqueda de huecos
  // del profesional (un `continue`), y por eso un dia con un retraso nunca
  // avisaba de sus huecos.
  excluirIds: Set<string>,
): ProblemaAgenda[] {
  const problemas: ProblemaAgenda[] = [];
  const efectivo = new Map<string, Fases>(citasProf.map((c) => [c.id, fasesDe(c)]));

  const movibles = citasProf
    .filter((c) => !c.grupoId && !excluirIds.has(c.id) && +new Date(c.inicio) > ahoraMs)
    .sort((a, b) => +new Date(a.inicio) - +new Date(b.inicio));

  for (const cand of movibles) {
    const propia = efectivo.get(cand.id)!;
    const obstaculos = citasProf.filter((c) => c.id !== cand.id).map((c) => efectivo.get(c.id)!);
    // El techo acota la busqueda: sin el, una cita de las 17:00 con la manana libre se
    // proponia adelantar 180 min, que ningun salon aplica.
    // La hora NUEVA nunca puede caer antes de ahora + margen de reaccion: si no,
    // se le mueve la cita a alguien que no ha tenido tiempo ni de leer el aviso.
    const desde = Math.max(ahoraMs + margenReaccionMs, aperturaMs, propia.ini - maxAdelantoMs);

    // Dos candidatos, no uno. Antes solo se buscaba el hueco MAS TEMPRANO y
    // despues se miraba si por casualidad habia caido dentro de un reposo: el
    // reposo nunca se buscaba, solo se etiquetaba. Por eso el organizador
    // "proponia adelantar en vez de aprovechar un reposo".
    const slotReposo = buscarHuecoEnTramos(propia, obstaculos, desde, cierreMs, tramos, true);
    const slotNormal = buscarHuecoEnTramos(propia, obstaculos, desde, cierreMs, tramos, false);

    const valido = (s: number | null) => s != null && propia.ini - s >= umbralMs;
    // Se aplica el candidato preferido (el reposo si lo hay): es el que queda
    // como estado encadenado para la siguiente cita de la pasada.
    const slot = valido(slotReposo) ? slotReposo! : valido(slotNormal) ? slotNormal! : null;
    if (slot == null) continue;

    const nueva = reubicar(propia, slot);
    if (hayColision([...obstaculos, nueva])) continue;
    efectivo.set(cand.id, nueva); // encadena: la siguiente cita de la pasada ya la ve movida

    const enReposo = valido(slotReposo);
    const update = toUpdate(cand, nueva);
    const desplazoMin = Math.round((propia.ini - slot) / MIN);

    // Segunda estrategia: el adelanto normal, cuando existe y es DISTINTO del
    // reposo. El usuario pidio ver las dos y elegir, no que decidiera el
    // sistema por el.
    const alternativas: EstrategiaRetraso[] = [];
    if (enReposo && valido(slotNormal) && slotNormal !== slot) {
      const nuevaAlt = reubicar(propia, slotNormal!);
      if (!hayColision([...obstaculos, nuevaAlt])) {
        const updAlt = toUpdate(cand, nuevaAlt);
        alternativas.push({
          tipo: 'mover_hueco',
          titulo: `Adelantar ${Math.round((propia.ini - slotNormal!) / MIN)} min (a ${fmtFechaHora(updAlt.inicio)})`,
          resumen: `${cand.cliente ?? 'La cita'} pasa a ${fmtFechaHora(updAlt.inicio)}, compactando el hueco.`,
          citasMovidas: 1,
          retrasoCierreMin: 0,
          updates: [updAlt],
          avisos: [],
          recomendada: false,
        });
      }
    }
    problemas.push({
      id: `${enReposo ? 'reposo_desaprovechado' : 'hueco_muerto'}:${cand.id}`,
      tipo: enReposo ? 'reposo_desaprovechado' : 'hueco_muerto',
      profesionalId: cand.profesional_id,
      profesionalNombre: '',
      titulo: enReposo ? 'Cabe en un reposo' : 'Se puede compactar',
      descripcion: enReposo
        ? `${cand.cliente ?? 'Una cita'} puede adelantarse a ${fmtFechaHora(update.inicio)}, aprovechando un reposo libre.`
        : `Hay un hueco sin usar antes de ${cand.cliente ?? 'esta cita'}; puede adelantarse a ${fmtFechaHora(update.inicio)}.`,
      citaIds: [cand.id],
      estrategias: [
        {
          tipo: enReposo ? 'aprovechar_reposo' : 'mover_hueco',
          titulo: `Adelantar ${desplazoMin} min (a ${fmtFechaHora(update.inicio)})`,
          resumen: enReposo
            ? `Aprovechas un tiempo muerto: ${cand.cliente ?? 'la cita'} pasa a ${fmtFechaHora(update.inicio)}.`
            : `${cand.cliente ?? 'La cita'} pasa a ${fmtFechaHora(update.inicio)}, compactando el hueco.`,
          citasMovidas: 1,
          retrasoCierreMin: 0,
          updates: [update],
          avisos: [],
          recomendada: true,
        },
        ...alternativas,
      ],
      // Zona = el hueco que se va a tapar (destino), no la posicion actual de la
      // cita: es lo que hay que mirar en la rejilla.
      zona: zona(cand.profesional_id, nueva.ini, nueva.fin),
      // De donde sale, para poder pintar la flecha "mueve ESTA hasta AQUI".
      zonaOrigen: zona(cand.profesional_id, propia.ini, propia.fin),
      accionCorta: `Adelantar a las ${fmtHora(update.inicio)}`,
      // El "por que no antes" es la duda numero uno al ver la propuesta: casi
      // siempre la respuesta es el techo de adelanto del salon.
      porQue: (() => {
        const topeMin = Math.round(maxAdelantoMs / MIN);
        const tocaTecho = propia.ini - slot >= maxAdelantoMs - 1;
        const base = `No se propone antes porque ${
          tocaTecho
            ? `el salón no adelanta una cita más de ${topeMin} min sobre su hora (se cambia en Ajustes → Agenda)`
            : 'antes de esa hora el hueco no cabe entero o hay otra cita delante'
        }.`;
        return `${base} Solo se avisa si se ganan al menos ${Math.round(umbralMs / MIN)} min.`;
      })(),
    });
  }
  return problemas;
}

// --- 4) Huecos INTERIORES que nadie puede tapar adelantandose: el aviso que
//        faltaba. Solo entre dos tramos ocupados (un dia que empieza tarde o
//        acaba pronto no es un "problema", es que no esta lleno). El reposo NO
//        cuenta como ocupacion: ahi el profesional esta libre. ---
function detectarHuecosVacios(
  citasProf: CitaOrganizar[],
  ahoraMs: number,
  umbralMs: number,
  bloqueos: { inicio: string; fin: string }[],
  // Destinos ya propuestos por detectarHuecos: ese hueco ya tiene tarjeta con
  // arreglo, no hace falta duplicarlo como aviso informativo.
  yaPropuestos: [number, number][],
  esHoy: boolean,
  // Horas en las que esa persona trabaja ese dia. Fuera de ahi no hay hueco que vender.
  tramos: TramoJornada[],
): ProblemaAgenda[] {
  if (citasProf.length === 0) return [];

  const ocupado: [number, number][] = [];
  for (const c of citasProf) {
    const f = fasesDe(c);
    const w = ventanasActivas(f);
    // Una cita que ya deberia haber acabado y sigue abierta ocupa al profesional
    // HASTA AHORA: sin esto se anunciaba como libre un tramo que esta pisado.
    // Si estamos dentro de su reposo la ultima ventana aun no ha llegado, asi
    // que no se estira (ahi el profesional si esta libre de verdad).
    const ult = w[w.length - 1];
    if (esHoy && f.ini <= ahoraMs && ult[1] < ahoraMs && ahoraMs - ult[1] <= MAX_RETRASO_MIN * MIN) {
      ult[1] = ahoraMs;
    }
    for (const v of w) ocupado.push(v);
  }
  // Solo los bloqueos de ESTE dia. Llegan los de toda la ventana cargada, y con el de ayer y el
  // de mañana como extremos salian «huecos» de madrugada y de un dia entero (1.345 min).
  const inicioDia = new Date(citasProf[0].inicio);
  inicioDia.setHours(0, 0, 0, 0);
  const finDia = new Date(inicioDia);
  finDia.setDate(finDia.getDate() + 1);
  for (const b of bloqueos) {
    const ini = +new Date(b.inicio);
    const fin = +new Date(b.fin);
    if (fin <= inicioDia.getTime() || ini >= finDia.getTime()) continue;
    ocupado.push([ini, fin]);
  }
  ocupado.sort((a, b) => a[0] - b[0]);

  const fundido: [number, number][] = [];
  for (const w of ocupado) {
    const ultimo = fundido[fundido.length - 1];
    if (ultimo && w[0] <= ultimo[1]) ultimo[1] = Math.max(ultimo[1], w[1]);
    else fundido.push([w[0], w[1]]);
  }

  const problemas: ProblemaAgenda[] = [];
  for (let i = 1; i < fundido.length; i++) {
    // Lo ya pasado no se puede aprovechar: cuenta solo el tramo desde ahora. Y dentro de cada
    // turno: el hueco entre la mañana y la tarde es la comida, no tiempo parado.
    const desde = Math.max(fundido[i - 1][1], ahoraMs);
    const hasta = fundido[i][0];
    for (const t of tramos) {
      const ini = Math.max(desde, t.desdeMs);
      const fin = Math.min(hasta, t.hastaMs);
      if (fin - ini < umbralMs) continue;
      if (yaPropuestos.some(([a, b]) => ini < b && a < fin)) continue;

      const libre = duracionTexto(Math.round((fin - ini) / MIN));
      problemas.push({
        id: `hueco_vacio:${citasProf[0].profesional_id}:${ini}`,
        tipo: 'hueco_vacio',
        profesionalId: citasProf[0].profesional_id,
        profesionalNombre: '',
        titulo: `${libre} libres`,
        descripcion: `De ${fmtHora(new Date(ini).toISOString())} a ${fmtHora(new Date(fin).toISOString())} no hay nadie, y ninguna cita del día puede adelantarse. Ofrécelo a la lista de espera.`,
        citaIds: [],
        estrategias: [],
        zona: zona(citasProf[0].profesional_id, ini, fin),
        accionCorta: `${libre} libres`,
        porQue: voz(`Ninguna cita del día cabe aquí sin romper otra cosa, o su clienta tendría que venir demasiado antes de su hora. Solo se avisa a partir de ${Math.round(umbralMs / MIN)} min.`, `Ninguna cita del día cabe aquí sin romper otra cosa, o su cliente tendría que venir demasiado antes de su hora. Solo se avisa a partir de ${Math.round(umbralMs / MIN)} min.`),
      });
    }
  }
  return problemas;
}

// --- 5) Fuera de jornada: cita confirmada/pendiente que cae FUERA de los
//        tramos del profesional (su horario laboral real) o DENTRO de un
//        bloqueo (vacaciones/descanso/baja) o en un dia cerrado por el salon.
//        Es el detector que faltaba: antes el organizador usaba tramosDelProfesional
//        solo para BUSCAR huecos nuevos, no para auditar las citas ya colocadas,
//        y por eso "no avisaba de citas en tramos en los que el trabajador no
//        trabaja". Ahora lo hace, aunque la cita se haya creado antes del
//        bloqueo (caso tipico: se pone vacaciones y ya habia una cita ese dia).
//
//        No trae estrategias (en Fase 1): es un AVISO para que el salon decida
//        reubicarla a mano, proponer al cliente, o reasignar a otro profesional.
//        Las estrategias de movimiento llegan con el motor multídia (Fase 2). ---
function detectarFueraJornada(
  citasProf: CitaOrganizar[],
  // Tramos trabajables del profesional ese dia (horarios_profesional).
  tramos: TramoJornada[],
  // Bloqueos del profesional ese dia.
  bloqueos: { inicio: string; fin: string }[],
  // True si el dia esta cerrado por cierres_negocio (todo es fuera de jornada).
  diaCerrado: boolean,
): ProblemaAgenda[] {
  if (citasProf.length === 0) return [];
  const problemas: ProblemaAgenda[] = [];
  const bloqueosMs = bloqueos.map((b) => [+new Date(b.inicio), +new Date(b.fin)] as [number, number]);

  for (const c of citasProf) {
    const f = fasesDe(c);
    const ventanas = ventanasActivas(f); // [[ini,finA], [finE,fin]?]
    // Razon del aviso: la primera que encontremos, para el texto.
    let razon: string | null = null;
    for (const v of ventanas) {
      const [vIni, vFin] = v;
      if (diaCerrado) {
        razon = 'el salón está cerrado este día';
        break;
      }
      // ¿Cae fuera de todos los tramos del profesional? Un tramo es
      // [desdeMs, hastaMs]; la ventana de la cita debe caber COMPLETA dentro de
      // alguno. Si solo un trozo sobresale, ya es fuera de jornada.
      const dentroDeAlgunTramo = tramos.some((t) => vIni >= t.desdeMs && vFin <= t.hastaMs);
      if (!dentroDeAlgunTramo) {
        razon = 'cae fuera del horario del profesional';
        break;
      }
      // ¿Cae dentro de un bloqueo (vacaciones/descanso/baja)?
      const chocaBloqueo = bloqueosMs.some(([bIni, bFin]) => vIni < bFin && bFin > bIni && vFin > bIni);
      if (chocaBloqueo) {
        razon = 'el profesional tiene un bloqueo (vacaciones/descanso/baja)';
        break;
      }
    }
    if (!razon) continue;

    problemas.push({
      id: `fuera_jornada:${c.id}`,
      tipo: 'fuera_jornada',
      profesionalId: c.profesional_id,
      profesionalNombre: '',
      titulo: diaCerrado ? 'Cita en día cerrado' : 'Cita fuera de jornada',
      descripcion: `${c.cliente ?? 'Una cita'} (${fmtFechaHora(c.inicio)}): ${razon}. Reubícala, propón otro día al cliente o asígnala a otro profesional.`,
      citaIds: [c.id],
      estrategias: [],
      zona: zona(c.profesional_id, f.ini, f.fin),
      accionCorta: diaCerrado ? 'Día cerrado' : 'Fuera de jornada',
      porQue: diaCerrado
        ? 'Este día está marcado como cierre del salón (festivo/vacaciones colectivas). Todas las citas de este día quedan fuera de jornada.'
        : 'La cita se creó antes de que existiera este bloqueo/horario, o se movió a mano: el organizador comprueba la coherencia contra el horario real del profesional, no contra el momento de creación.',
    });
  }
  return problemas;
}

// --- 6) Fase 4: avisos suaves (detectarAvisos). Informativos, sin estrategias:
//         son "cosas que el organizador ya ve" pero que antes no decia. ---

// Cita 'pendiente' que empieza en menos de ventanaSinConfirmarH horas y nadie
// ha confirmado. El salon decide: confirmar, avisar por WhatsApp o dejarla.
function detectarSinConfirmar(
  citasProf: CitaOrganizar[],
  ahoraMs: number,
  ventanaMs: number,
  esHoy: boolean,
): ProblemaAgenda[] {
  if (!esHoy) return []; // solo importa para citas que estan a punto de llegar
  const problemas: ProblemaAgenda[] = [];
  for (const c of citasProf) {
    const ini = +new Date(c.inicio);
    if (c.estado !== 'pendiente') continue;
    if (ini <= ahoraMs) continue; // ya empezo: dejo de ser "sin confirmar"
    if (ini - ahoraMs > ventanaMs) continue;
    problemas.push({
      id: `sin_confirmar:${c.id}`,
      tipo: 'sin_confirmar',
      profesionalId: c.profesional_id,
      profesionalNombre: '',
      titulo: 'Cita sin confirmar',
      descripcion: `${c.cliente ?? voz('Una clienta', 'Un cliente')} llega ${fmtFechaHora(c.inicio)} y la cita sigue pendiente de confirmar.`,
      citaIds: [c.id],
      estrategias: [],
      zona: zona(c.profesional_id, ini, +new Date(c.fin)),
      accionCorta: 'Sin confirmar',
      porQue: `Se avisa de las citas pendientes que empiezan en menos de ${Math.round(ventanaMs / 3600000)} h: es el momento de confirmar o avisar, no cuando ya está en la puerta.`,
    });
  }
  return problemas;
}

// Cliente con no_presentadas previas (historial dentro del buffer de citas que
// recibe el analizador) con una cita proxima. Cada ausencia pasada cuesta el
// hueco entero: conviene confirmar de verdad o pedir senal.
function detectarNoShowRiesgo(
  citasProf: CitaOrganizar[],
  historial: CitaOrganizar[], // TODAS las citas del buffer (incluidas pasadas)
  ahoraMs: number,
  umbralNoShow: number,
  esHoy: boolean,
): ProblemaAgenda[] {
  if (!esHoy) return [];
  // Veces que cada cliente no se presento en el pasado (cualquier profesional).
  const noShowsPorCliente = new Map<string, number>();
  for (const h of historial) {
    if (h.estado !== 'no_presentada') continue;
    if (+new Date(h.inicio) >= ahoraMs) continue;
    if (!h.cliente) continue;
    noShowsPorCliente.set(h.cliente, (noShowsPorCliente.get(h.cliente) ?? 0) + 1);
  }
  const problemas: ProblemaAgenda[] = [];
  for (const c of citasProf) {
    if (!c.cliente) continue;
    const faltas = noShowsPorCliente.get(c.cliente) ?? 0;
    if (faltas < umbralNoShow) continue;
    if (+new Date(c.inicio) <= ahoraMs) continue;
    problemas.push({
      id: `no_show_riesgo:${c.id}`,
      tipo: 'no_show_riesgo',
      profesionalId: c.profesional_id,
      profesionalNombre: '',
      titulo: 'Riesgo de ausencia',
      descripcion: `${c.cliente} no se presento ${faltas} vez${faltas > 1 ? 'es' : ''} antes y tiene cita ${fmtFechaHora(c.inicio)}. Confirma o pide senal.`,
      citaIds: [c.id],
      estrategias: [],
      zona: zona(c.profesional_id, +new Date(c.inicio), +new Date(c.fin)),
      accionCorta: 'Riesgo de ausencia',
      porQue: `El aviso salta a partir de ${umbralNoShow} ausencia${umbralNoShow > 1 ? 's' : ''} previa${umbralNoShow > 1 ? 's' : ''} del mismo cliente dentro de la ventana de citas cargada.`,
    });
  }
  return problemas;
}

// Profesional ACTIVO con horario explicito ese dia (horarios_profesional) y
// cero citas. Sin horario explicito no se emite: no sabemos si ese dia le toca
// trabajar, y un falso "jornada sin cubrir" cada semana seria ruido.
function detectarJornadaSinCubrir(
  profesionales: { id: string; nombre: string; categoria?: string | null; activo?: boolean }[],
  citasDelDia: Map<string, CitaOrganizar[]>,
  horariosProf: HorarioProfesional[] | undefined,
  fechaRefIso: string,
): ProblemaAgenda[] {
  if (!horariosProf || horariosProf.length === 0) return [];
  const dow = new Date(fechaRefIso).getDay(); // 0=domingo, como horarios_profesional
  const problemas: ProblemaAgenda[] = [];
  for (const p of profesionales) {
    if (p.activo === false) continue;
    const trabajaHoy = horariosProf.some((h) => h.profesional_id === p.id && h.dia_semana === dow);
    if (!trabajaHoy) continue;
    const citas = citasDelDia.get(p.id);
    if (citas && citas.length > 0) continue;
    // Zona = primer tramo del dia (para poder ensenar la jornada vacia).
    const tramos = horariosProf
      .filter((h) => h.profesional_id === p.id && h.dia_semana === dow)
      .map((h) => ({ desdeMs: horaSobreFecha(fechaRefIso, h.hora_inicio), hastaMs: horaSobreFecha(fechaRefIso, h.hora_fin) }))
      .filter((t): t is { desdeMs: number; hastaMs: number } => t.desdeMs != null && t.hastaMs != null)
      .sort((a, b) => a.desdeMs - b.desdeMs);
    const primero = tramos[0];
    if (!primero) continue;
    problemas.push({
      id: `jornada_sin_cubrir:${p.id}:${fechaRefIso.substring(0, 10)}`,
      tipo: 'jornada_sin_cubrir',
      profesionalId: p.id,
      profesionalNombre: '',
      titulo: 'Jornada sin citas',
      descripcion: `${p.nombre} trabaja este día y no tiene ninguna cita.`,
      citaIds: [],
      estrategias: [],
      zona: zona(p.id, primero.desdeMs, primero.hastaMs),
      accionCorta: 'Jornada vacia',
      porQue: 'Solo se avisa cuando el profesional tiene horario puesto para este día: sin horario no se sabe si le toca trabajar.',
    });
  }
  return problemas;
}

// --- Orquestador: agrupa por profesional, prioriza retraso > solape > huecos,
//     filtra al dia de ahoraMs y rellena el nombre del profesional. ---
export function analizarAgendaDia(
  citas: CitaOrganizar[],
  profesionales: { id: string; nombre: string; categoria?: string | null; activo?: boolean }[],
  opts?: AnalisisAgendaOpts,
): ProblemaAgenda[] {
  const ahoraMs = opts?.ahoraMs ?? Date.now();
  // Dia analizado: el que se esta mirando en la agenda (por defecto, hoy).
  const diaMs = opts?.diaMs ?? ahoraMs;
  const esHoy = esMismoDiaLocal(new Date(diaMs).toISOString(), ahoraMs);
  // Corte "lo que ya no se puede aprovechar". Hoy es el reloj; en un dia futuro
  // es el arranque del dia (esta entero por delante, da igual a que hora se mire).
  const inicioDelDia = new Date(diaMs);
  inicioDelDia.setHours(0, 0, 0, 0);
  const corteMs = esHoy ? ahoraMs : inicioDelDia.getTime();
  const umbralHuecoMs = (opts?.umbralHuecoMin ?? AGENDA_UMBRAL_HUECO_MIN_DEFAULT) * MIN;
  const maxAdelantoMs = (opts?.maxAdelantoMin ?? AGENDA_MAX_ADELANTO_MIN_DEFAULT) * MIN;
  const margenReaccionMs = Math.max(0, opts?.margenReaccionMin ?? AGENDA_MARGEN_REACCION_MIN_DEFAULT) * MIN;
  const nombrePorId = new Map(profesionales.map((p) => [p.id, p.nombre]));
  const inicioPorId = new Map(citas.map((c) => [c.id, +new Date(c.inicio)]));

  // Un dia que ya termino no se reorganiza: no hay nada que mover.
  const finDelDia = new Date(diaMs);
  finDelDia.setHours(23, 59, 59, 999);
  if (finDelDia.getTime() < ahoraMs) return [];

  const porProfesional = new Map<string, CitaOrganizar[]>();
  for (const c of citas) {
    if (c.estado !== 'confirmada' && c.estado !== 'pendiente') continue;
    if (!esMismoDiaLocal(c.inicio, diaMs)) continue;
    const lista = porProfesional.get(c.profesional_id) ?? [];
    lista.push(c);
    porProfesional.set(c.profesional_id, lista);
  }

  const activos = profesionales.filter((p) => p.activo !== false);

  const bloqueosPorProf = new Map<string, { inicio: string; fin: string }[]>();
  for (const b of opts?.bloqueos ?? []) {
    const lista = bloqueosPorProf.get(b.profesional_id) ?? [];
    lista.push({ inicio: b.inicio, fin: b.fin });
    bloqueosPorProf.set(b.profesional_id, lista);
  }

  const problemas: ProblemaAgenda[] = [];
  for (const [profId, citasProfSinOrdenar] of porProfesional) {
    const citasProf = [...citasProfSinOrdenar].sort((a, b) => +new Date(a.inicio) - +new Date(b.inicio));
    const jornadaSalon = ventanaDelDia(citasProf[0].inicio, opts?.horarios, opts?.cierres);
    const { aperturaMs, cierreMs } = jornadaSalon;
    // ¿El dia esta cerrado por el salon (festivo / cierres_negocio)? Se calcula
    // una sola vez por dia: lo usa detectarFueraJornada para etiquetar todas las
    // citas como "dia cerrado" con un texto mas claro que "fuera de jornada".
    const diaCerrado = esCierreDelDia(citasProf[0].inicio, opts?.cierres);
    // Jornada REAL del profesional. Sin esto se usaba la ventana del salon para
    // todos, y el organizador podia proponer una hora en la que esa persona no
    // trabaja.
    const tramos = tramosDelProfesional(
      citasProf[0].inicio,
      profId,
      opts?.horariosProfesional,
      jornadaSalon,
    );

    // Citas ya comprometidas por un arreglo de este profesional. Antes, con un
    // retraso o un solape se hacia `continue` y ese profesional se quedaba sin
    // analizar los huecos en toda la pasada; ahora solo se excluyen las citas
    // concretas que ya tienen propuesta, para no dar dos ordenes sobre la misma.
    const comprometidas = new Set<string>();

    // Fuera de jornada se detecta ANTES que nada: es una cita mal colocada que
    // hay que avisar (y, en Fase 2, reubicar). Va antes que retraso/solape para
    // que si una cita esta fuera de jornada Y ademas choca, se vean ambos (no
    // se excluyen entre si: fuera_jornada no anade a `comprometidas`).
    problemas.push(
      ...detectarFueraJornada(citasProf, tramos, bloqueosPorProf.get(profId) ?? [], diaCerrado),
    );

    // El retraso solo tiene sentido HOY: en un dia futuro nadie llega tarde
    // todavia, y mirando un dia pasado saldria todo retrasado. Fase 4: ahora se
    // reportan TODOS los retrasos del profesional (tope 3), no solo el primero.
    const retrasos = esHoy && !opts?.sinRetrasos
      ? detectarRetrasos(citasProf, ahoraMs, cierreMs, aperturaMs, maxAdelantoMs, comprometidas)
      : [];
    for (const r of retrasos) {
      problemas.push(r);
      r.citaIds.forEach((id) => comprometidas.add(id));
    }

    const candidatos = activos
      .filter((p) => p.id !== profId)
      .map((p) => ({
        id: p.id,
        nombre: p.nombre,
        categoria: p.categoria ?? null,
        ocupacion: (porProfesional.get(p.id) ?? []) as CitaRetraso[],
        bloqueos: bloqueosPorProf.get(p.id) ?? [],
      }));

    const solapes = detectarSolapes(citasProf, corteMs, cierreMs, candidatos, aperturaMs, maxAdelantoMs);
    for (const s of solapes) {
      problemas.push(s);
      s.citaIds.forEach((id) => comprometidas.add(id));
    }

    const huecos = detectarHuecos(
      citasProf,
      corteMs,
      cierreMs,
      umbralHuecoMs,
      aperturaMs,
      maxAdelantoMs,
      margenReaccionMs,
      tramos,
      comprometidas,
    );
    problemas.push(...huecos);

    problemas.push(
      ...detectarHuecosVacios(
        citasProf,
        corteMs,
        umbralHuecoMs,
        bloqueosPorProf.get(profId) ?? [],
        huecos.map((h) => [+new Date(h.zona.desde), +new Date(h.zona.hasta)] as [number, number]),
        esHoy,
        tramos,
      ),
    );

    // Fase 4: avisos suaves, solo si el consumidor los pide (detectarAvisos).
    if (opts?.detectarAvisos) {
      problemas.push(
        ...detectarSinConfirmar(citasProf, ahoraMs, (opts?.ventanaSinConfirmarH ?? 24) * 60 * MIN, esHoy),
        ...detectarNoShowRiesgo(citasProf, citas, ahoraMs, opts?.umbralNoShow ?? 1, esHoy),
      );
    }
  }

  // Fase 4: jornada sin cubrir y config faltante, una sola vez por dia. Solo
  // con detectarAvisos (los consumidores historicos no los piden).
  if (opts?.detectarAvisos) {
    const fechaRefIso = new Date(diaMs).toISOString();
    problemas.push(
      ...detectarJornadaSinCubrir(activos, porProfesional, opts?.horariosProfesional, fechaRefIso),
    );
    if (!opts?.horarios || opts.horarios.length === 0) {
      problemas.push({
        id: `config_faltante:${new Date(diaMs).toISOString().substring(0, 10)}`,
        tipo: 'config_faltante',
        profesionalId: '',
        profesionalNombre: 'Salón',
        titulo: 'Horario del salón sin configurar',
        descripcion: 'No hay horarios en Configuración, así que el organizador está usando un horario de respaldo genérico. Configura tus horarios para que las propuestas encajen con tu jornada real.',
        citaIds: [],
        estrategias: [],
        zona: zona('', inicioDelDia.getTime(), inicioDelDia.getTime() + 60 * MIN),
        accionCorta: 'Falta configurar',
        porQue: 'Sin el horario del salón, el análisis usa un horario global por defecto y puede proponer horas fuera de tu jornada real.',
      });
    }
  }

  // Orden temporal: por la cita implicada o, si no hay ninguna (hueco_vacio),
  // por el inicio de la zona resaltada.
  const claveTemporal = (p: ProblemaAgenda) =>
    inicioPorId.get(p.citaIds[0] ?? '') ?? +new Date(p.zona.desde);

  return problemas
    .map((p) => ({ ...p, profesionalNombre: nombrePorId.get(p.profesionalId) ?? 'Profesional' }))
    .sort((a, b) => claveTemporal(a) - claveTemporal(b));
}

// --- Orquestador MULTÍDIA: recorre varios dias llamando a analizarAgendaDia y
//     etiqueta cada problema con su fechaDia. Es la entrada del organizador
//     "inteligente" (Fase 2): en vez de mirar solo el dia visible, mira toda la
//     ventana (hoy + N dias) para poder proponer mover citas a otro dia, ver
//     problemas futuros y avisar de citas fuera de jornada antes de que lleguen.
//
//     Mantiene el contrato de analizarAgendaDia: puro, sin BD, reutiliza las
//     mismas opciones (horarios, bloqueos, cierres, limites). El unico añadido
//     es el rango [desdeMs, hastaMs] y el etiquetado por fecha.
//
//     Cuidado con la zona horaria: se itera en dias LOCALES (medianoche a
//     medianoche del salon), no en dias UTC. Un rango que cruce la madrugada
//     española (UTC+1/+2) descuadraria los dias si se usase toISOString sin mas.
export function analizarAgendaRango(
  citas: CitaOrganizar[],
  profesionales: { id: string; nombre: string; categoria?: string | null; activo?: boolean }[],
  opts: AnalisisAgendaOpts & { desdeMs: number; hastaMs: number },
): ProblemaAgenda[] {
  const { desdeMs, hastaMs, ...optsDia } = opts;
  const problemas: ProblemaAgenda[] = [];
  // Iteracion dia a dia en hora local. Empezamos en la medianoche local de
  // desdeMs y avanzamos 24h hasta pasarnos de hastaMs.
  const inicioLocal = new Date(desdeMs);
  inicioLocal.setHours(0, 0, 0, 0);
  const finLocal = new Date(hastaMs);
  finLocal.setHours(23, 59, 59, 999);

  const cursor = new Date(inicioLocal);
  // Limite de seguridad: nunca mas de 31 dias, para evitar un loop infinito si
  // alguien llama con un rango absurdo.
  let dias = 0;
  while (cursor.getTime() <= finLocal.getTime() && dias < 31) {
    const fechaYmd =
      `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
    const delDia = analizarAgendaDia(citas, profesionales, { ...optsDia, diaMs: cursor.getTime() });
    for (const p of delDia) {
      problemas.push({ ...p, fechaDia: fechaYmd });
    }
    cursor.setDate(cursor.getDate() + 1);
    dias++;
  }
  return problemas;
}

// --- Movimientos listos para chispaOps.ejecutarAccion({tipo:'optimizar_agenda'}):
//     mismo camino de escritura (y auditoria) que usa el chatbot. ---
export function estrategiaAMovimientos(
  estrategia: EstrategiaRetraso,
  citasPorId: Map<string, CitaOrganizar>,
): { cita_id: string; nuevo_inicio: string; nuevo_fin: string; nuevo_fin_activa?: string; nuevo_fin_espera?: string; nuevo_profesional_id?: string; cliente_nombre: string }[] {
  return estrategia.updates.map((u: UpdateRetraso) => ({
    cita_id: u.id,
    nuevo_inicio: u.inicio,
    nuevo_fin: u.fin,
    nuevo_fin_activa: u.fin_activa,
    nuevo_fin_espera: u.fin_espera,
    nuevo_profesional_id: u.profesional_id,
    cliente_nombre: citasPorId.get(u.id)?.cliente ?? '',
  }));
}
