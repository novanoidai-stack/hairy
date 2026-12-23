// Todo lo que el inspector le pide a la base de datos.
//
// Las decisiones viven en funciones puras (estadoCita, reglasCita, dineroCita,
// cadenaOperaciones); aqui solo se ejecutan. Regla de este fichero: supabase-js no
// lanza, resuelve con { error }, asi que cada llamada mira su error. Lo que falla
// y no se puede arreglar en el sitio se lanza para que la pantalla lo diga.
import { supabase } from '@/lib/supabase';
import { CITA_STATUS, CITA_STATUS_ACTIVOS, CITA_STATUS_BLOQUEAN_SOLAPE } from '@/lib/constants';
import { ejecutarAccion, type AccionPropuesta } from '@/lib/chispaOps';
import { validarHorarioLaboral } from '@/lib/horarios';
import { reportarError } from '@/lib/reportarError';
import { obtenerNivelCliente } from '@/lib/fidelizacion';
import type { CobroDia } from '@/lib/caja/resumenDia';
import type { EstrategiaRetraso } from '@/lib/retrasos';
import type { CitaFase } from './citaFases';
import type { PagoCita } from './dineroCita';
import { primeraFase, type MarcaFase } from './estadoCita';
import type { FilaHistorial } from './presentacionCita';
import {
  avisoDeCierre,
  chequearCandidata,
  claveDia,
  tonoDesdeFicha,
  type ActualizacionTiempos,
  type BloqueoAgenda,
  type CitaDia,
  type LineaConsumo,
  type Marcas,
} from './reglasCita';
import type { ModoSolapamiento } from './solapamiento';
import { tiemposEfectivos, type ServicioTiempos, type Tiempos } from './reglasCita';
import { voz } from '../negocio/voz';

const anotar = (e: unknown) => reportarError(e, { origen: 'app', tipo: 'operativo' });

function exigir(error: unknown): void {
  if (error) throw error;
}

// --- Lo que la agenda no trae ------------------------------------------------

export interface ExtraAddon {
  addon_id: string;
  service_addons?: { id?: string; nombre?: string | null; precio?: number | string | null } | null;
}

export interface ProductoCita {
  producto_id: string;
  nombre: string;
  precio_cents: number;
  cantidad: number;
}

export interface ExtrasCita {
  id: string;
  negocio_id: string;
  canal?: string | null;
  created_at?: string | null;
  deposito_requerido?: boolean | null;
  deposito_pagado?: boolean | null;
  deposito_importe?: number | string | null;
  senal_enviada?: boolean | null;
  confirmacion_enviada?: boolean | null;
  recordatorio_enviado?: boolean | null;
  es_oferta_espera?: boolean | null;
  presupuesto_id?: string | null;
  motivo_cancelacion?: string | null;
  cancelado_por?: string | null;
  cita_addons?: ExtraAddon[] | null;
  cita_productos?: ProductoCita[] | null;
  pagos?: PagoCita[] | null;
  cita_fases?: CitaFase[] | null;
}

// La agenda selecciona lo que pinta. Lo demas se pide al abrir, en una sola
// consulta y para toda la cadena, en vez de las seis que lanzaba el modal.
const COLS_EXTRAS =
  'id, negocio_id, canal, created_at, deposito_requerido, deposito_pagado, deposito_importe, senal_enviada, ' +
  'confirmacion_enviada, recordatorio_enviado, es_oferta_espera, presupuesto_id, motivo_cancelacion, cancelado_por, ' +
  'cita_addons(addon_id, service_addons(id, nombre, precio)), ' +
  'cita_productos(producto_id, nombre, precio_cents, cantidad), ' +
  'pagos(id, tipo, importe_cents, estado, metodo, pasarela, paid_at), ' +
  'cita_fases(id, orden, tipo, inicio, fin, profesional_id, recurso_tipo, etiqueta, iniciada_at, cerrada_at)';

export async function cargarExtras(ids: string[]): Promise<ExtrasCita[]> {
  const { data, error } = await supabase.from('citas').select(COLS_EXTRAS).in('id', ids);
  exigir(error);
  return (data ?? []) as unknown as ExtrasCita[];
}

// --- Estado ------------------------------------------------------------------

export async function aplicarEstado(ids: string[], estado: string): Promise<void> {
  const dbEstado = estado === CITA_STATUS.FINALIZADA ? CITA_STATUS.COMPLETADA : estado;
  const { error } = await supabase.from('citas').update({ estado: dbEstado }).in('id', ids);
  exigir(error);
}

/**
 * «Ha llegado». Se apunta en la primera fase (ver lib/agenda/estadoCita.ts). Una
 * reserva sin confirmar que se presenta queda confirmada de paso: ya esta aqui.
 */
export async function marcarLlegada(
  cita: { id: string; estado?: string | null; cita_fases?: MarcaFase[] | null },
  idsEstado: string[],
  ahora: string,
): Promise<void> {
  const primera = primeraFase(cita.cita_fases);
  if (!primera?.id) throw new Error('Esta cita no tiene fases. Recarga la agenda e inténtalo otra vez.');
  const { error } = await supabase.from('cita_fases').update({ iniciada_at: ahora }).eq('id', primera.id);
  exigir(error);
  if (cita.estado === CITA_STATUS.PENDIENTE) await aplicarEstado(idsEstado, CITA_STATUS.CONFIRMADA);
}

export async function deshacerLlegada(citaId: string): Promise<void> {
  const { error } = await supabase
    .from('cita_fases')
    .update({ iniciada_at: null, cerrada_at: null })
    .eq('cita_id', citaId)
    .eq('tipo', 'activa');
  exigir(error);
}

/** Lo que queda en marcha al cerrar una cita se cierra con ella. */
export async function cerrarFasesAbiertas(ids: string[]): Promise<void> {
  const { error } = await supabase
    .from('cita_fases')
    .update({ cerrada_at: new Date().toISOString() })
    .in('cita_id', ids)
    .not('iniciada_at', 'is', null)
    .is('cerrada_at', null);
  // Es una marca de tiempo real, no el estado de la cita: si falla no se deshace nada.
  if (error) anotar(error);
}

/**
 * `crear_cobro_desde_cita` no toca el estado, asi que la cita seguia «confirmada»
 * hasta que pasara el cron. Quien cobra da la cita por terminada.
 */
export async function cerrarTrasCobro(ids: string[]): Promise<void> {
  const { error } = await supabase
    .from('citas')
    .update({ estado: CITA_STATUS.COMPLETADA })
    .in('id', ids)
    .in('estado', [CITA_STATUS.PENDIENTE, CITA_STATUS.CONFIRMADA]);
  if (error) anotar(error);
  await cerrarFasesAbiertas(ids);
}

export async function terminarCitas(ids: string[]): Promise<void> {
  await aplicarEstado(ids, CITA_STATUS.COMPLETADA);
  await cerrarFasesAbiertas(ids);
}

export async function alternarConfirmacionClienta(citaId: string, valor: boolean): Promise<void> {
  const { error } = await supabase
    .from('citas')
    .update({ confirmada_cliente: valor, confirmada_at: valor ? new Date().toISOString() : null })
    .eq('id', citaId);
  exigir(error);
}

// --- Fases -------------------------------------------------------------------

export async function iniciarReposo(citaId: string, fases: CitaFase[], fase: CitaFase): Promise<void> {
  const { data, error } = await supabase.rpc('iniciar_fase_reposo', { p_cita_id: citaId, p_orden: fase.orden });
  exigir(error);
  const res = data as { ok?: boolean; error?: string } | null;
  if (!res?.ok) throw new Error(res?.error || 'No se pudo iniciar el reposo.');
  // Empezar el reposo es acabar el trabajo de antes: asi queda medido lo que duro.
  const previa = fases.filter((f) => f.orden < fase.orden).pop();
  if (previa?.id && previa.iniciada_at && !previa.cerrada_at) {
    const { error: e2 } = await supabase
      .from('cita_fases')
      .update({ cerrada_at: new Date().toISOString() })
      .eq('id', previa.id);
    if (e2) anotar(e2);
  }
}

export async function finalizarReposo(citaId: string, fases: CitaFase[], fase: CitaFase): Promise<void> {
  const { data, error } = await supabase.rpc('finalizar_fase_reposo', { p_cita_id: citaId, p_orden: fase.orden });
  exigir(error);
  const res = data as { ok?: boolean; error?: string } | null;
  if (!res?.ok) throw new Error(res?.error || 'No se pudo cerrar el reposo.');
  const siguiente = fases.find((f) => f.orden > fase.orden);
  if (siguiente?.id && !siguiente.iniciada_at) {
    const { error: e2 } = await supabase
      .from('cita_fases')
      .update({ iniciada_at: new Date().toISOString() })
      .eq('id', siguiente.id);
    if (e2) anotar(e2);
  }
}

/**
 * Va por `mover_frontera_fase` y no por dos `update` sueltos: son dos escrituras
 * que tienen que caer juntas o no caer, y a medias dejaban hueco o solape.
 */
export async function moverFrontera(faseId: string, siguienteId: string, nueva: string): Promise<void> {
  const { data, error } = await supabase.rpc('mover_frontera_fase', {
    p_fase_id: faseId,
    p_siguiente_fase_id: siguienteId,
    p_nuevo: nueva,
  });
  exigir(error);
  const res = data as { ok?: boolean; error?: string } | null;
  if (!res?.ok) throw new Error(res?.error || 'No se pudo mover la frontera.');
}

// --- No vino y dinero ----------------------------------------------------------

const MOTIVOS_NO_VINO: Record<string, string> = {
  no_autorizado: 'No tienes permiso para marcar ausencias.',
  cita_futura: 'La cita aún no ha pasado.',
  estado_no_valido: 'Solo se puede marcar en citas sin confirmar, confirmadas o terminadas.',
};

/**
 * Solo lo llama un toque de una persona, nunca un proceso: puede capturar una
 * fianza. Si el salon captura en automatico y hay retencion, se captura aqui.
 */
export async function marcarNoVino(citaId: string, ids: string[]): Promise<void> {
  for (const id of ids) {
    const { data, error } = await supabase.rpc('marcar_cita_no_show', { p_cita_id: id });
    const res = (data ?? {}) as {
      ok?: boolean;
      error?: string;
      hold_pago_id?: string | null;
      capturar_auto?: boolean;
    };
    if (error || !res.ok) {
      // Un tramo secundario que no se puede marcar no para el resto.
      if (id === citaId) {
        throw error ?? new Error(MOTIVOS_NO_VINO[res.error ?? ''] ?? 'No se pudo marcar que no vino.');
      }
      continue;
    }
    if (res.capturar_auto && res.hold_pago_id) {
      const { error: errHold } = await supabase.functions.invoke('capturar-hold', {
        body: { pago_id: res.hold_pago_id },
      });
      if (errHold) anotar(errHold);
    }
  }
}

export async function gestionarFianza(pagoId: string, accion: 'capturar' | 'liberar'): Promise<void> {
  const fn = accion === 'capturar' ? 'capturar-hold' : 'liberar-hold';
  const { data, error } = await supabase.functions.invoke(fn, { body: { pago_id: pagoId } });
  if (error || !(data as { ok?: boolean } | null)?.ok) {
    throw new Error(
      accion === 'capturar'
        ? 'No se pudo capturar la fianza. Puede que ya se haya procesado.'
        : 'No se pudo liberar la fianza. Puede que ya se haya procesado.',
    );
  }
}

const MOTIVOS_ANULAR: Record<string, string> = {
  no_autorizado: 'Solo el propietario o la dirección pueden anular cobros.',
  motivo_requerido: 'Hace falta un motivo para anular el cobro.',
  cobro_no_encontrado: 'No se encuentra el cobro.',
  usa_reembolso: 'Este cobro es online: anúlalo con Reembolsar en Caja.',
};

export async function anularCobro(citaId: string, motivo: string): Promise<void> {
  const { data, error } = await supabase.rpc('anular_cobro', { p_cita_id: citaId, p_motivo: motivo });
  exigir(error);
  const res = (data ?? {}) as { ok?: boolean; error?: string };
  if (!res.ok) throw new Error(MOTIVOS_ANULAR[res.error ?? ''] ?? 'No se pudo anular el cobro.');
}

export interface CobroCita extends CobroDia {
  id: string;
  total_cents: number;
  cobrado_at?: string | null;
  estado?: string | null;
}

export async function cargarCobro(citaId: string): Promise<CobroCita | null> {
  const { data, error } = await supabase
    .from('cobros')
    .select('id, total_cents, propina_cents, descuento_cents, efectivo_cents, datafono_cents, online_cents, bizum_cents, metodo, cobrado_at, estado, tarjetas_regalo_movimientos(importe_cents)')
    .eq('cita_id', citaId)
    .eq('estado', 'completado')
    .order('created_at', { ascending: false })
    .limit(1);
  exigir(error);
  return (data?.[0] as CobroCita | undefined) ?? null;
}

// --- Cancelar y lista de espera ------------------------------------------------

export interface DatosCancelacion {
  citaId: string;
  ids: string[];
  quien: 'clienta' | 'negocio';
  motivo: string;
  /** Tambien las siguientes de la serie. */
  serie?: { serieId: string; desde: string } | null;
}

export async function cancelarCitas(d: DatosCancelacion): Promise<void> {
  const payload = {
    oculta_en_calendario: true,
    cancelado_por: d.quien,
    motivo_cancelacion: d.motivo.trim() || null,
    estado: CITA_STATUS.CANCELADA,
  };
  const { error } = await supabase.from('citas').update(payload).in('id', d.ids);
  exigir(error);
  if (d.serie) {
    // Solo lo que sigue vivo: una cita ya hecha de la serie no se anula.
    const { error: e2 } = await supabase
      .from('citas')
      .update(payload)
      .eq('serie_id', d.serie.serieId)
      .gte('inicio', d.serie.desde)
      .in('estado', [CITA_STATUS.PENDIENTE, CITA_STATUS.CONFIRMADA])
      .neq('id', d.citaId);
    exigir(e2);
  }
}

export async function restaurarCitas(ids: string[], forzada: boolean): Promise<void> {
  const { error } = await supabase
    .from('citas')
    .update({
      oculta_en_calendario: false,
      estado: CITA_STATUS.PENDIENTE,
      cancelado_por: null,
      motivo_cancelacion: null,
      ...(forzada ? { solape_forzado: true } : {}),
    })
    .in('id', ids);
  exigir(error);
}

export interface CandidataHueco {
  id: string;
  nombre?: string | null;
  telefono?: string | null;
  franja?: string | null;
  nota?: string | null;
}

export interface HuecoLiberado {
  /** La mejor candidata, para avisarla por WhatsApp. */
  propuesta: { candidata: any; citaOrigen: any } | null;
  /** Las demas compatibles, para asignar a mano. */
  candidatas: CandidataHueco[];
}

/** Quien de la lista de espera podria ocupar el hueco. Si falla, no hay panel y ya. */
export async function buscarQuienOcupaElHueco(citaId: string): Promise<HuecoLiberado> {
  const { data: match, error } = await supabase.rpc('matching_lista_espera', { p_cita_id: citaId });
  if (error) anotar(error);
  const m = match as { ok?: boolean; candidata?: unknown; cita_origen?: unknown } | null;
  if (m?.ok && m.candidata && m.cita_origen) {
    return { propuesta: { candidata: m.candidata, citaOrigen: m.cita_origen }, candidatas: [] };
  }
  const { data, error: e2 } = await supabase.rpc('candidatos_para_hueco', { p_cita_id: citaId });
  if (e2) anotar(e2);
  return { propuesta: null, candidatas: Array.isArray(data) ? (data as CandidataHueco[]) : [] };
}

export async function asignarCandidata(citaId: string, candidataId: string): Promise<void> {
  const { data, error } = await supabase.rpc('asignar_candidato_hueco', {
    p_cita_id: citaId,
    p_candidato_id: candidataId,
  });
  exigir(error);
  const res = data as { ok?: boolean; error?: string } | null;
  if (!res?.ok) throw new Error('No se pudo asignar el hueco. Puede que ya no esté disponible.');
}

export async function avisarCandidata(
  accion: Extract<AccionPropuesta, { tipo: 'avisar_lista_espera_match' }>,
  usuarioId: string,
): Promise<void> {
  const r = await ejecutarAccion(accion, usuarioId);
  if (!r.ok) throw new Error(r.error || voz('No se pudo avisar a la clienta.', 'No se pudo avisar al cliente.'));
}

// --- Comprobar una colocacion --------------------------------------------------

export interface Comprobacion {
  rechazos: string[];
  avisos: string[];
  solapa: boolean;
}

export interface EntradaComprobacion {
  citaId?: string;
  negocioId: string;
  marcas: Marcas;
  profesionalId: string;
  nombreProf: string;
  modo: ModoSolapamiento;
  /** Mirar horario laboral. No hace falta si ni la hora ni el profesional cambian. */
  horario?: boolean;
  sufijo?: string;
  /** Cita a domicilio: su trayecto tambien tiene que caber. */
  traslado?: { antesMin: number; despuesMin: number } | null;
}

/**
 * Comprueba contra la BD, no contra lo que hay pintado. Mover a otro dia se
 * validaba contra las citas del dia VISIBLE, asi que el destino nunca se miraba.
 */
export async function comprobarColocacion(e: EntradaComprobacion): Promise<Comprobacion> {
  const antes = e.traslado?.antesMin ?? 0;
  const despues = e.traslado?.despuesMin ?? 0;
  // El tramo de la candidata, con su trayecto si va a domicilio.
  const iniIso = new Date(e.marcas.inicio.getTime() - antes * 60_000).toISOString();
  const finIso = new Date(e.marcas.fin.getTime() + despues * 60_000).toISOString();
  // Las vecinas se buscan con margen: el trayecto de OTRA cita puede caer encima aunque su
  // [inicio, fin] no toque. Cuantas solapan de verdad lo decide chequearCandidata.
  const margen = TRASLADO_MAX_MIN * 60_000;
  const [bloqueos, citas, cierre, errHorario] = await Promise.all([
    supabase
      .from('bloqueos_profesional')
      .select('profesional_id, inicio, fin, tipo, motivo')
      .eq('profesional_id', e.profesionalId)
      .lt('inicio', finIso)
      .gt('fin', iniIso),
    supabase
      .from('citas')
      .select('id, profesional_id, inicio, fin_activa, fin_espera, fin, estado, traslado_antes_min, traslado_despues_min')
      .eq('profesional_id', e.profesionalId)
      .in('estado', CITA_STATUS_BLOQUEAN_SOLAPE)
      .lt('inicio', new Date(Date.parse(finIso) + margen).toISOString())
      .gt('fin', new Date(Date.parse(iniIso) - margen).toISOString()),
    supabase
      .from('cierres_negocio')
      .select('motivo')
      .eq('negocio_id', e.negocioId)
      .eq('fecha', claveDia(e.marcas.inicio))
      .maybeSingle(),
    e.horario ? validarHorarioLaboral(e.profesionalId, e.marcas.inicio, e.marcas.fin) : Promise.resolve(null),
  ]);
  exigir(bloqueos.error);
  exigir(citas.error);
  if (cierre.error) anotar(cierre.error);

  const r = chequearCandidata(e.marcas, {
    nombreProf: e.nombreProf,
    modo: e.modo,
    sufijo: e.sufijo,
    profesionalId: e.profesionalId,
    excluirId: e.citaId,
    bloqueos: (bloqueos.data ?? []) as BloqueoAgenda[],
    citas: (citas.data ?? []) as CitaDia[],
    errHorario,
    traslado: e.traslado,
  });
  const avisoCierre = avisoDeCierre(cierre.data as { motivo?: string | null } | null);
  return {
    rechazos: r.rechazos,
    avisos: avisoCierre ? [...r.avisos, avisoCierre] : r.avisos,
    solapa: r.solapa,
  };
}

// --- Guardar los cambios de una cita ------------------------------------------

/** Tope del trayecto de ida o de vuelta. El mismo CHECK que citas_traslado_rango. */
export const TRASLADO_MAX_MIN = 240;

export interface CambiosCita {
  inicio: string;
  fin: string;
  fin_activa: string;
  fin_espera: string;
  cliente_id: string | null;
  servicio_id: string | null;
  profesional_id: string;
  notas: string | null;
  formula_producto: string | null;
  formula_tono: string | null;
  formula_tiempo_min: number | null;
  formula_resultado: string | null;
  formula_notas: string | null;
  /**
   * Cita a domicilio. Opcionales: solo viajan si la seccion se ha usado, para que una cita normal
   * se guarde igual que siempre.
   */
  domicilio?: boolean;
  domicilio_direccion?: string | null;
  traslado_antes_min?: number;
  traslado_despues_min?: number;
  domicilio_tarifa?: number | null;
}

async function aplicarTiempos(updates: ActualizacionTiempos[]): Promise<unknown[]> {
  const fallos: unknown[] = [];
  for (const { id, ...campos } of updates) {
    const { error } = await supabase.from('citas').update(campos).eq('id', id);
    if (error) fallos.push(error);
  }
  return fallos;
}

export interface EntradaGuardar {
  citaId: string;
  negocioId: string;
  antes: { inicio: string; fin: string; profesional_id?: string | null };
  cambios: CambiosCita;
  /** Solo se marca, nunca se desmarca aqui: ver la nota de abajo. */
  forzada: boolean;
  /** Citas que hay que mover antes, porque esta va a ocupar su sitio. */
  antesDeGuardar?: ActualizacionTiempos[];
  /** Citas que hay que mover despues, porque esta deja su sitio libre. */
  despuesDeGuardar?: ActualizacionTiempos[];
}

/**
 * Guarda y arrastra lo que haga falta, en el orden que deja pasar el candado de
 * solapes. El orden importa: alargando una cita, primero se apartan las de detras,
 * y de la ultima a la primera. Hacerlo al reves (lo que hacia el modal) chocaba con
 * `citas_solape_profesional_excl` y el alargado fallaba justo cuando hacia falta.
 *
 * Devuelve cuantas citas arrastradas no se pudieron mover: la principal ya esta
 * guardada y abortar a medias dejaria la agenda peor, pero hay que decirlo.
 */
export async function guardarCambios(e: EntradaGuardar): Promise<number> {
  const previos = [...(e.antesDeGuardar ?? [])].sort((a, b) => b.inicio.localeCompare(a.inicio));
  const fallos = await aplicarTiempos(previos);

  const { error } = await supabase
    .from('citas')
    .update({
      ...e.cambios,
      // Solo se MARCA: si la cita ya estaba forzada y se mueve a un hueco limpio,
      // quitarle la marca la devolveria al indice del candado y el propio UPDATE
      // fallaria contra la cita con la que convivia.
      ...(e.forzada ? { solape_forzado: true } : {}),
    })
    .eq('id', e.citaId);
  exigir(error);

  const posteriores = [...(e.despuesDeGuardar ?? [])].sort((a, b) => a.inicio.localeCompare(b.inicio));
  fallos.push(...(await aplicarTiempos(posteriores)));
  fallos.forEach(anotar);

  const cambios: Array<{ campo: string; valor_anterior: string | null; valor_nuevo: string | null }> = [];
  const mismoInstante = (a?: string | null, b?: string | null) =>
    !!a && !!b && new Date(a).getTime() === new Date(b).getTime();
  if (!mismoInstante(e.antes.inicio, e.cambios.inicio)) {
    cambios.push({ campo: 'inicio', valor_anterior: e.antes.inicio, valor_nuevo: e.cambios.inicio });
  }
  if (!mismoInstante(e.antes.fin, e.cambios.fin)) {
    cambios.push({ campo: 'fin', valor_anterior: e.antes.fin, valor_nuevo: e.cambios.fin });
  }
  if (e.antes.profesional_id !== e.cambios.profesional_id) {
    cambios.push({
      campo: 'profesional_id',
      valor_anterior: e.antes.profesional_id ?? null,
      valor_nuevo: e.cambios.profesional_id,
    });
  }
  if (cambios.length > 0) {
    // Mejor esfuerzo: la cita ya esta guardada y no se deshace por esto, pero sin
    // anotar el fallo la cita se queda sin rastro de quien la cambio.
    const { error: errHist } = await supabase.from('citas_historial').insert(
      cambios.map((c) => ({ ...c, cita_id: e.citaId, negocio_id: e.negocioId, motivo: 'Edicion manual' })),
    );
    if (errHist) anotar(errHist);
  }
  return fallos.length;
}

export async function aplicarEstrategiaRetraso(
  estrategia: EstrategiaRetraso,
  avisarClientas: boolean,
): Promise<number> {
  const avisar = new Set(
    avisarClientas
      ? estrategia.avisos.filter((a) => String(a.telefono ?? '').trim().length >= 6).map((a) => a.cita_id)
      : [],
  );
  const updates = [...estrategia.updates].sort((a, b) => b.inicio.localeCompare(a.inicio));
  let fallos = 0;
  for (const { id, ...campos } of updates) {
    const { error } = await supabase
      .from('citas')
      .update({ ...campos, ...(avisar.has(id) ? { retraso_aviso_pendiente: true } : {}) })
      .eq('id', id);
    if (error) {
      anotar(error);
      fallos += 1;
    }
  }
  return fallos;
}

// --- Encadenar -----------------------------------------------------------------

export interface EntradaEslabon {
  cita: { id: string; grupo_id?: string | null; cliente_id?: string | null };
  negocioId: string;
  servicioId: string;
  profesionalId: string;
  marcas: Marcas;
  orden: number;
  forzada: boolean;
}

export async function crearEslabon(e: EntradaEslabon): Promise<void> {
  const { data: sesion } = await supabase.auth.getUser();
  const grupoId = e.cita.grupo_id ?? crypto.randomUUID();
  const { error } = await supabase.from('citas').insert({
    negocio_id: e.negocioId,
    profesional_id: e.profesionalId,
    servicio_id: e.servicioId,
    cliente_id: e.cita.cliente_id ?? null,
    inicio: e.marcas.inicio.toISOString(),
    fin: e.marcas.fin.toISOString(),
    fin_activa: e.marcas.finActiva.toISOString(),
    fin_espera: e.marcas.finEspera.toISOString(),
    estado: CITA_STATUS.PENDIENTE,
    canal: 'manual',
    creado_por: sesion.user?.id ?? null,
    grupo_id: grupoId,
    orden_en_grupo: e.orden,
    solape_forzado: e.forzada,
  });
  exigir(error);
  if (!e.cita.grupo_id) {
    const { error: e2 } = await supabase
      .from('citas')
      .update({ grupo_id: grupoId, orden_en_grupo: 0 })
      .eq('id', e.cita.id);
    exigir(e2);
  }
}

// --- Extras y productos ----------------------------------------------------------

export async function ponerExtra(citaId: string, addonId: string): Promise<void> {
  const { error } = await supabase.from('cita_addons').insert({ cita_id: citaId, addon_id: addonId });
  exigir(error);
}

export async function quitarExtra(citaId: string, addonId: string): Promise<void> {
  const { error } = await supabase.from('cita_addons').delete().eq('cita_id', citaId).eq('addon_id', addonId);
  exigir(error);
}

export interface ProductoInventario {
  id: string;
  nombre: string;
  categoria?: string | null;
  precio_cents?: number | null;
  stock_minimo?: number | null;
  inventario?: Array<{ unidades?: number | null }> | null;
}

export async function cargarInventario(negocioId: string): Promise<ProductoInventario[]> {
  const { data, error } = await supabase
    .from('productos')
    .select('id, nombre, categoria, precio_cents, stock_minimo, inventario(unidades)')
    .eq('negocio_id', negocioId)
    .eq('activo', true)
    .order('nombre');
  exigir(error);
  return (data ?? []) as ProductoInventario[];
}

export async function anadirProducto(citaId: string, productoId: string): Promise<void> {
  const { error } = await supabase.rpc('cita_producto_add', { p_cita_id: citaId, p_producto_id: productoId });
  exigir(error);
}

export async function quitarProducto(citaId: string, productoId: string): Promise<void> {
  const { error } = await supabase.rpc('cita_producto_remove', { p_cita_id: citaId, p_producto_id: productoId });
  exigir(error);
}

// --- La clienta ------------------------------------------------------------------

export interface FichaClienta {
  id: string;
  nombre?: string | null;
  telefono?: string | null;
  email?: string | null;
  notas?: string | null;
  alergias?: string | null;
  sensibilidades_cuero?: string | null;
  bebida_preferida?: string | null;
  ultima_visita?: string | null;
  total_visitas?: number | null;
  ticket_medio?: number | string | null;
  frecuencia_dias?: number | null;
  noshows_count?: number | null;
  etiquetas?: string[] | null;
  bloqueado?: boolean | null;
  bloqueo_motivo?: string | null;
}

export async function cargarFicha(clienteId: string): Promise<FichaClienta | null> {
  const { data, error } = await supabase
    .from('clientes')
    .select(
      'id, nombre, telefono, email, notas, alergias, sensibilidades_cuero, bebida_preferida, ultima_visita, ' +
        'total_visitas, ticket_medio, frecuencia_dias, noshows_count, etiquetas, bloqueado, bloqueo_motivo',
    )
    .eq('id', clienteId)
    .maybeSingle();
  exigir(error);
  return (data as unknown as FichaClienta | null) ?? null;
}

export interface Reconocimiento {
  nivel: { nombre: string; visitas: number } | null;
  riesgo: { nivel: string; no_shows?: number } | null;
}

/** Fidelidad y riesgo de no venir. Son informacion: si fallan no se enseñan y ya. */
export async function cargarReconocimiento(clienteId: string): Promise<Reconocimiento> {
  const [nivel, riesgo] = await Promise.all([
    obtenerNivelCliente(clienteId).catch((e) => {
      anotar(e);
      return null;
    }),
    supabase.rpc('riesgo_no_show_cliente', { p_cliente_id: clienteId }),
  ]);
  if (riesgo.error) anotar(riesgo.error);
  return {
    nivel: nivel?.ok && nivel.nivel_nombre ? { nombre: nivel.nivel_nombre, visitas: nivel.visitas ?? 0 } : null,
    riesgo: (riesgo.data as Reconocimiento['riesgo']) ?? null,
  };
}

export async function guardarAlergias(clienteId: string, texto: string): Promise<void> {
  const { error } = await supabase
    .from('clientes')
    .update({ alergias: texto.trim() || null })
    .eq('id', clienteId);
  exigir(error);
}

/** Lectura y escritura seguidas para no pisar otras etiquetas de la clienta. */
export async function alternarEtiqueta(clienteId: string, etiqueta: string): Promise<string[]> {
  const { data, error } = await supabase.from('clientes').select('etiquetas').eq('id', clienteId).single();
  exigir(error);
  const actuales: string[] = (data as { etiquetas?: string[] | null } | null)?.etiquetas ?? [];
  const siguientes = actuales.includes(etiqueta)
    ? actuales.filter((x) => x !== etiqueta)
    : [...actuales, etiqueta];
  const { error: e2 } = await supabase.from('clientes').update({ etiquetas: siguientes }).eq('id', clienteId);
  exigir(e2);
  return siguientes;
}

export interface VisitaClienta {
  id: string;
  inicio: string;
  servicio_id?: string | null;
  profesional_id?: string | null;
  estado?: string | null;
}

export async function cargarVisitas(clienteId: string, excluirId: string): Promise<VisitaClienta[]> {
  const { data, error } = await supabase
    .from('citas')
    .select('id, inicio, servicio_id, profesional_id, estado')
    .eq('cliente_id', clienteId)
    .neq('id', excluirId)
    .order('inicio', { ascending: false })
    .limit(100);
  exigir(error);
  return (data ?? []) as VisitaClienta[];
}

// --- Formula -----------------------------------------------------------------------

export interface FormulaCita {
  producto: string;
  tono: string;
  tiempo: string;
  resultado: string;
  notas: string;
}

export interface FormulaEncontrada {
  formula: Partial<FormulaCita>;
  origen: 'cita' | 'ficha';
}

/** La ultima formula de esta clienta: en sus citas y, si no, en su ficha tecnica. */
export interface VisitasCliente {
  /** Inicio de sus visitas hechas, de la mas reciente a la mas antigua. */
  hechas: string[];
  /** Su proxima cita viva, si ya tiene una: entonces no se le propone otra. */
  proxima: string | null;
}

/** Lo que hace falta para proponer la proxima cita al cobrar (lib/agenda/proximaVisita.ts). */
export async function visitasDeCliente(negocioId: string, clienteId: string): Promise<VisitasCliente> {
  const ahora = new Date().toISOString();
  const [hechas, futura] = await Promise.all([
    supabase
      .from('citas')
      .select('inicio')
      .eq('negocio_id', negocioId)
      .eq('cliente_id', clienteId)
      .eq('estado', CITA_STATUS.COMPLETADA)
      .lte('inicio', ahora)
      .order('inicio', { ascending: false })
      .limit(24),
    supabase
      .from('citas')
      .select('inicio')
      .eq('negocio_id', negocioId)
      .eq('cliente_id', clienteId)
      .in('estado', CITA_STATUS_ACTIVOS)
      .gt('inicio', ahora)
      .order('inicio', { ascending: true })
      .limit(1),
  ]);
  exigir(hechas.error);
  exigir(futura.error);
  return {
    hechas: (hechas.data ?? []).map((c: any) => c.inicio),
    proxima: futura.data?.[0]?.inicio ?? null,
  };
}

export interface DomicilioPrevio {
  direccion: string;
  antesMin: number;
  despuesMin: number;
}

/** La ultima cita a domicilio de esa persona, para no volver a escribir la direccion. */
export async function ultimoDomicilio(clienteId: string, excluirId?: string | null): Promise<DomicilioPrevio | null> {
  let q = supabase
    .from('citas')
    .select('domicilio_direccion, traslado_antes_min, traslado_despues_min')
    .eq('cliente_id', clienteId)
    .eq('domicilio', true)
    .not('domicilio_direccion', 'is', null);
  // Desde una cita abierta no se cuenta ella misma; desde «Nueva cita» todavia no hay ninguna.
  if (excluirId) q = q.neq('id', excluirId);
  const { data, error } = await q.order('inicio', { ascending: false }).limit(1);
  exigir(error);
  const previa = data?.[0];
  if (!previa?.domicilio_direccion) return null;
  return {
    direccion: previa.domicilio_direccion,
    antesMin: previa.traslado_antes_min ?? 0,
    despuesMin: previa.traslado_despues_min ?? 0,
  };
}

export async function ultimaFormula(clienteId: string, excluirId: string): Promise<FormulaEncontrada | null> {
  const { data: citas, error } = await supabase
    .from('citas')
    .select('formula_producto, formula_tono, formula_tiempo_min, formula_notas, formula_resultado')
    .eq('cliente_id', clienteId)
    .neq('id', excluirId)
    .order('inicio', { ascending: false })
    .limit(5);
  exigir(error);
  const previa = (citas ?? []).find((c) => c.formula_producto || c.formula_tono);
  if (previa) {
    return {
      origen: 'cita',
      formula: {
        producto: previa.formula_producto ?? undefined,
        tono: previa.formula_tono ?? undefined,
        tiempo: previa.formula_tiempo_min != null ? String(previa.formula_tiempo_min) : undefined,
        notas: previa.formula_notas ?? undefined,
        resultado: previa.formula_resultado ?? undefined,
      },
    };
  }
  const { data: fichas, error: e2 } = await supabase
    .from('fichas_tecnicas_color')
    .select('marca_producto, oxidante_volumen, formula, notas, tiempo_exposicion_min')
    .eq('cliente_id', clienteId)
    .order('fecha', { ascending: false })
    .limit(1);
  exigir(e2);
  const f = fichas?.[0];
  if (!f) return null;
  return {
    origen: 'ficha',
    formula: {
      producto: f.marca_producto ?? undefined,
      tono: tonoDesdeFicha(f.formula, f.oxidante_volumen) || undefined,
      tiempo: f.tiempo_exposicion_min ? String(f.tiempo_exposicion_min) : undefined,
      notas: f.notas ?? undefined,
    },
  };
}

/** Devuelve cuantas lineas casaron con un producto del inventario. */
export async function descontarFormula(citaId: string, lineas: LineaConsumo[]): Promise<number> {
  const { data, error } = await supabase.rpc('descontar_consumo_formula', {
    p_cita_id: citaId,
    p_lineas: lineas as unknown as never,
  });
  exigir(error);
  return Number((data as { descontados?: number } | null)?.descontados ?? 0);
}

// --- Historial ---------------------------------------------------------------------

export async function cargarHistorial(citaId: string): Promise<FilaHistorial[]> {
  const { data, error } = await supabase
    .from('citas_historial')
    .select('campo, valor_anterior, valor_nuevo, motivo, created_at')
    .eq('cita_id', citaId)
    .order('created_at', { ascending: false })
    .limit(20);
  exigir(error);
  return (data ?? []) as FilaHistorial[];
}

// --- Duracion y dia ----------------------------------------------------------------

/** Lo que tarda este profesional en este servicio. Al cambiar uno de los dos se recalcula. */
export async function cargarTiemposEfectivos(
  profesionalId: string,
  servicioId: string,
  servicio: ServicioTiempos | null | undefined,
): Promise<Tiempos> {
  const [override, ajuste] = await Promise.all([
    supabase
      .from('professional_service_overrides')
      .select('duracion, duracion_espera_min, duracion_activa_extra_min')
      .eq('professional_id', profesionalId)
      .eq('service_id', servicioId)
      .maybeSingle(),
    supabase
      .from('duraciones_profesional')
      .select('duracion_activa_min, duracion_espera_min, duracion_activa_extra_min')
      .eq('profesional_id', profesionalId)
      .eq('servicio_id', servicioId)
      .maybeSingle(),
  ]);
  if (override.error) anotar(override.error);
  if (ajuste.error) anotar(ajuste.error);
  return tiemposEfectivos(servicio, override.data, ajuste.data);
}

export interface DiaProfesional {
  citas: CitaDia[];
  bloqueos: BloqueoAgenda[];
}

/** Lo que hay un dia para un profesional, o para todo el salon si no se dice. */
export async function cargarDia(negocioId: string, dia: Date, profesionalId?: string): Promise<DiaProfesional> {
  const desde = new Date(dia);
  desde.setHours(0, 0, 0, 0);
  const hasta = new Date(desde.getTime() + 86400000);
  let citas = supabase
    .from('citas')
    .select('id, inicio, fin, fin_activa, fin_espera, profesional_id, cliente_id, servicio_id, grupo_id, orden_en_grupo, estado, traslado_antes_min, traslado_despues_min')
    .eq('negocio_id', negocioId)
    .gte('inicio', desde.toISOString())
    .lt('inicio', hasta.toISOString())
    .in('estado', CITA_STATUS_BLOQUEAN_SOLAPE);
  let bloqueos = supabase
    .from('bloqueos_profesional')
    .select('id, profesional_id, inicio, fin, tipo, motivo, recurrencia, recurrencia_padre_id')
    .eq('negocio_id', negocioId)
    .lt('inicio', hasta.toISOString())
    .gt('fin', desde.toISOString());
  if (profesionalId) {
    citas = citas.eq('profesional_id', profesionalId);
    bloqueos = bloqueos.eq('profesional_id', profesionalId);
  }
  const [c, b] = await Promise.all([citas, bloqueos]);
  exigir(c.error);
  exigir(b.error);
  return { citas: (c.data ?? []) as CitaDia[], bloqueos: (b.data ?? []) as BloqueoAgenda[] };
}
