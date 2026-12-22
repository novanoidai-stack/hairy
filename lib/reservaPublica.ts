// Cliente de las paginas publicas: portal de reservas, gestion de la cita, pagos, presupuesto,
// contacto y resenas. Todo pasa por RPC security definer y edge functions; no se toca ninguna tabla.
//
// Este fichero entra en el bundle del portal (scripts/build-portal.mjs), no en el de la app. Por
// eso no importa supabase-js ni nada de React Native: las paginas publicas no cargan el peso de la
// app de gestion (H-8.2). Lo vigila scripts/vigilantes/portal-ligero.mjs.

import { escribir, leer, llamarEdge } from './portal/red';
import type { Hueco } from './portal/huecos';
import type { MarcaNegocio } from './negocio/enlaces';

export { normalizarTelefonoE164 } from './portal/telefono';

export interface PortalServicio {
  id: string;
  nombre: string;
  descripcion: string | null;
  precio: number;
  duracion: number; // minutos totales (activa + espera + extra)
  categoria_id: string | null;
  categoria_nombre: string | null;
  categoria_color: string | null;
  prepago: boolean;
  foto_url: string | null;
}

export interface PortalProfesional {
  id: string;
  nombre: string;
  color: string;
  // Solo con web propia: ahi el equipo ya se ensena con su foto.
  foto?: string | null;
}

export interface PortalNegocio {
  slug: string;
  nombre: string | null;
  logo_url: string | null;
  direccion: string | null;
  telefono: string | null;
  web: string | null;
  // Ciudad del salon: la pinta la cabecera del portal. Sin esto el portal decia
  // "Salon de belleza · Madrid" a todo el mundo.
  ciudad: string | null;
  idioma: string;
  mostrar_precios: 'catalogo' | 'tras_seleccion' | 'nunca';
  color_acento: string;
  fondo_portal_url: string | null;
  analytics_config?: { enabled: boolean; measurementId: string; consentGiven: boolean };
  captcha_site_key?: string | null;
  // false: el salon no tiene acceso (prueba caducada o baja). `servicios` llega vacio.
  suscripcion_activa?: boolean;
  // Lo que anade la migracion portal_info_para_la_clienta. Mientras no este aplicada no llega y
  // el portal se comporta como antes: zona de la Peninsula y todas las funciones a la vista.
  zona?: string | null;
  funciones?: { lista_espera?: boolean; resenas?: boolean; senales?: boolean } | null;
  link_resena_google?: string | null;
  // Su web propia: tema, direccion y paginas abiertas (migracion web_propia).
  marca?: MarcaNegocio | null;
  // Reservar a domicilio desde el portal (migracion domicilio_en_el_portal). Sin ella no llega y el
  // portal solo reserva en el salon. El trayecto no viene: lo pone el servidor.
  domicilio?: PortalDomicilio | null;
}

export interface PortalDomicilio {
  activo: boolean;
  tarifa?: number | string | null;
  codigos_postales?: string[] | null;
  // Quien no va a domicilio, quien no atiende en el salon (llega aunque el portal no reserve a
  // domicilio) y los servicios que no se hacen en casa. Vacias: nadie, nadie y ninguno.
  solo_salon?: string[] | null;
  solo_domicilio?: string[] | null;
  sin_servicios?: string[] | null;
  // Codigos postales con otro precio de desplazamiento (domicilio_zonas). El trayecto no viene.
  zonas?: { codigos?: string[] | null; tarifa?: number | string | null }[] | null;
}

export interface PortalInfo {
  negocio: PortalNegocio;
  servicios: PortalServicio[];
  profesionales: PortalProfesional[];
}

export type SlotDisponible = Hueco;

export interface CrearCitaResult {
  cita_id: string;
  cliente_id: string;
  estado: 'pendiente' | 'confirmada';
  deposito_requerido: boolean;
  deposito_importe: number;
  // Token del enlace de pago. Lo devuelve la migracion reserva_publica_blindada; sin ella, el
  // enlace solo llega por WhatsApp.
  pago_token?: string | null;
  inicio: string;
  fin: string;
}

export interface CrearCitaArgs {
  slug: string;
  servicioId: string;
  profesionalId: string;
  inicioISO: string;
  clienteNombre: string;
  clienteTelefono: string;
  clienteEmail?: string;
  notas?: string;
  consentimientoDatos?: boolean;
  consienteIa?: boolean;
  captchaToken?: string; // Token de Turnstile / CAPTCHA
  canal?: string;
}

// Hasta donde se pregunta por dias libres. Es un tope: lo que de verdad se puede reservar lo decide
// cada salon con su antelacion maxima, y eso lo aplica la BD.
export const HORIZONTE_DIAS = 120;

// Cabecera + servicios reservables + profesionales del salon. null si el portal no existe / esta apagado.
export async function getPortalInfo(slug: string): Promise<PortalInfo | null> {
  return (await leer<PortalInfo | null>('portal_info', { p_slug: slug })) ?? null;
}

// Huecos libres para un servicio en una fecha ('YYYY-MM-DD'), opcionalmente filtrando por profesional.
export async function getDisponibilidad(
  slug: string,
  servicioId: string,
  fecha: string,
  profesionalId?: string | null,
): Promise<SlotDisponible[]> {
  const datos = await leer<SlotDisponible[] | null>('disponibilidad_publica', {
    p_slug: slug,
    p_servicio_id: servicioId,
    p_fecha: fecha,
    p_profesional_id: profesionalId ?? null,
  });
  return datos ?? [];
}

// ---------------------------------------------------------------------------
// Reserva de VARIOS servicios en la misma visita (cadena).
//
// El portal deja añadir los servicios que la clienta suele olvidar. A partir de
// ahi todo se calcula con la duracion SUMADA: si no, el portal enseñaria huecos
// que solo caben para el primero y la reserva reventaria al final, despues de
// que la clienta haya metido sus datos.
//
// Las versiones de un solo servicio siguen existiendo tal cual: las usa el
// agente de WhatsApp.
// ---------------------------------------------------------------------------

// Servicio que se propone añadir antes de pasar a la hora.
export interface ServicioSugerido {
  id: string;
  nombre: string;
  descripcion: string | null;
  precio: number;
  duracion_min: number;
  // El sugerido requiere senal (prepago_requerido en servicios). Añadido
  // ago-2026: sin esto el resumen del portal decia "pago en el salon" cuando
  // un sugerido requeria senal que la cadena si cobraba.
  prepago?: boolean | null;
  // 'manual' = lo configuro el dueño; 'aprendido' = lo dedujo el historial.
  motivo: 'manual' | 'aprendido';
}

// Que suele acompañar a lo que la clienta ya lleva elegido. Maximo 3.
export async function getSugerenciasPortal(
  slug: string,
  servicioIds: string[],
): Promise<ServicioSugerido[]> {
  if (servicioIds.length === 0) return [];
  try {
    const datos = await leer<ServicioSugerido[] | null>('sugerencias_portal', {
      p_slug: slug,
      p_servicio_ids: servicioIds,
    });
    return datos ?? [];
  } catch {
    // Que no se caiga la reserva por no poder sugerir: es un extra, no el flujo.
    return [];
  }
}

export async function getDisponibilidadCadena(
  slug: string,
  servicioIds: string[],
  fecha: string,
  profesionalId?: string | null,
): Promise<SlotDisponible[]> {
  const datos = await leer<SlotDisponible[] | null>('disponibilidad_publica_cadena', {
    p_slug: slug,
    p_servicio_ids: servicioIds,
    p_fecha: fecha,
    p_profesional_id: profesionalId ?? null,
  });
  return datos ?? [];
}

export async function getDiasDisponiblesCadena(
  slug: string,
  servicioIds: string[],
  profesionalId?: string | null,
  dias = HORIZONTE_DIAS,
): Promise<string[]> {
  const datos = await leer<{ dia: string }[] | null>('portal_dias_disponibles_cadena', {
    p_slug: slug,
    p_servicio_ids: servicioIds,
    p_profesional_id: profesionalId ?? null,
    p_dias: dias,
  });
  return (datos ?? []).map((r) => r.dia);
}

export interface CrearCitaCadenaResult extends CrearCitaResult {
  grupo_id: string;
  precio_total: number;
  tramos: { cita_id: string; servicio_id: string; inicio: string; fin: string }[];
}

// A domicilio: los mismos dias y horas, pero con el trayecto de ida y vuelta del salon dentro y solo
// con quien va a domicilio. El trayecto lo pone el servidor segun el codigo postal (cada zona tiene el
// suyo); aqui no se manda. Sin codigo postal, el trayecto general.
export async function getDiasDomicilio(
  slug: string,
  servicioIds: string[],
  profesionalId?: string | null,
  dias = HORIZONTE_DIAS,
  codigoPostal?: string | null,
): Promise<string[]> {
  const datos = await leer<{ dia: string }[] | null>('portal_dias_domicilio', {
    p_slug: slug,
    p_servicio_ids: servicioIds,
    p_profesional_id: profesionalId ?? null,
    p_dias: dias,
    ...(codigoPostal ? { p_codigo_postal: codigoPostal } : {}),
  });
  return (datos ?? []).map((r) => r.dia);
}

export async function getDisponibilidadDomicilio(
  slug: string,
  servicioIds: string[],
  fecha: string,
  profesionalId?: string | null,
  codigoPostal?: string | null,
): Promise<SlotDisponible[]> {
  const datos = await leer<SlotDisponible[] | null>('disponibilidad_publica_domicilio', {
    p_slug: slug,
    p_servicio_ids: servicioIds,
    p_fecha: fecha,
    p_profesional_id: profesionalId ?? null,
    ...(codigoPostal ? { p_codigo_postal: codigoPostal } : {}),
  });
  return datos ?? [];
}

export interface CrearCitaDomicilioResult extends CrearCitaResult {
  grupo_id?: string | null;
  domicilio: true;
  domicilio_tarifa: number | string | null;
}

// Reserva a domicilio, de uno o de varios servicios. El servidor comprueba que el salon lo ofrece, el
// codigo postal (y de el saca precio y trayecto), quien va y que el trayecto cabe; despues hace lo de siempre (captcha, telefono, senal).
export function crearCitaPublicaDomicilio(
  args: Omit<CrearCitaArgs, 'servicioId' | 'canal'> & { servicioIds: string[]; direccion: string; codigoPostal: string; red?: boolean },
): Promise<CrearCitaDomicilioResult> {
  // La de la red hace lo mismo y ademas apunta quien ha traido la cita.
  return escribir<CrearCitaDomicilioResult>(args.red ? 'crear_cita_publica_red' : 'crear_cita_publica_domicilio', {
    p_slug: args.slug,
    p_servicio_ids: args.servicioIds,
    p_profesional_id: args.profesionalId,
    p_inicio: args.inicioISO,
    p_nombre: args.clienteNombre,
    p_telefono: args.clienteTelefono,
    p_direccion: args.direccion,
    p_codigo_postal: args.codigoPostal,
    p_email: args.clienteEmail ?? null,
    p_notas: args.notas ?? null,
    p_consiente_ia: args.consienteIa ?? false,
    p_captcha_token: args.captchaToken ?? null,
  });
}

// Crea la visita entera: una cita por servicio, encadenadas y con `grupo_id`
// comun. Todo o nada: si el ultimo tramo no cabe, no se reserva ninguno.
export function crearCitaPublicaCadena(
  args: Omit<CrearCitaArgs, 'servicioId'> & { servicioIds: string[] },
): Promise<CrearCitaCadenaResult> {
  return escribir<CrearCitaCadenaResult>('crear_cita_publica_cadena', {
    p_slug: args.slug,
    p_servicio_ids: args.servicioIds,
    p_profesional_id: args.profesionalId,
    p_inicio: args.inicioISO,
    p_nombre: args.clienteNombre,
    p_telefono: args.clienteTelefono,
    p_email: args.clienteEmail ?? null,
    p_notas: args.notas ?? null,
    p_consiente_ia: args.consienteIa ?? false,
    p_captcha_token: args.captchaToken ?? null,
    p_canal: args.canal ?? 'web',
  });
}

// Dias (YYYY-MM-DD, zona del salon) con AL MENOS un hueco reservable en el horizonte.
// De un solo viaje: el portal auto-selecciona el primer dia disponible y atenua el resto.
export async function getDiasDisponibles(
  slug: string,
  servicioId: string,
  profesionalId?: string | null,
  dias = HORIZONTE_DIAS,
): Promise<string[]> {
  const datos = await leer<{ dia: string }[] | null>('portal_dias_disponibles', {
    p_slug: slug,
    p_servicio_id: servicioId,
    p_profesional_id: profesionalId ?? null,
    p_dias: dias,
  });
  return (datos ?? []).map((r) => r.dia);
}

// Crea la cita (canal='web'). El servidor revalida disponibilidad y antelacion.
export function crearCitaPublica(args: CrearCitaArgs): Promise<CrearCitaResult> {
  return escribir<CrearCitaResult>('crear_cita_publica', {
    p_slug: args.slug,
    p_servicio_id: args.servicioId,
    p_profesional_id: args.profesionalId,
    p_inicio: args.inicioISO,
    p_nombre: args.clienteNombre,
    p_telefono: args.clienteTelefono,
    p_email: args.clienteEmail ?? null,
    p_notas: args.notas ?? null,
    p_consiente_ia: args.consienteIa ?? false,
    p_captcha_token: args.captchaToken ?? null,
    p_canal: args.canal ?? 'web',
  });
}

// Reserva de grupo: cada asistente su servicio + profesional, todos misma hora de inicio.
// Escenarios típicos: bodas, madres+hijas, grupo de amigas. Máximo 6 asistentes.
export interface AsistenteGrupo {
  nombre: string;
  servicioId: string;
  profesionalId: string;
  notas?: string;
}
export interface CrearGrupoArgs {
  slug: string;
  inicioISO: string;
  reservanteNombre: string;
  reservanteTelefono: string;
  reservanteEmail?: string;
  asistentes: AsistenteGrupo[];
  consentimientoDatos?: boolean;
  captchaToken?: string;
}
export interface CrearGrupoResult {
  grupo_id: string;
  cliente_id: string;
  total: number;
  citas: { cita_id: string; orden: number; nombre: string }[];
  inicio: string;
}
export function crearGrupoPublico(args: CrearGrupoArgs): Promise<CrearGrupoResult> {
  return escribir<CrearGrupoResult>('crear_cita_publica_grupo', {
    p_slug: args.slug,
    p_inicio: args.inicioISO,
    p_reservante_nombre: args.reservanteNombre,
    p_reservante_telefono: args.reservanteTelefono,
    p_reservante_email: args.reservanteEmail ?? null,
    p_asistentes: args.asistentes.map((a) => ({
      nombre: a.nombre,
      servicio_id: a.servicioId,
      profesional_id: a.profesionalId,
      notas: a.notas ?? null,
    })),
    p_consentimiento_datos: args.consentimientoDatos ?? true,
    p_captcha_token: args.captchaToken ?? null,
  });
}

// Apunta al cliente a la lista de espera. Abierto a cualquiera (crea el cliente si no
// existe); la prioridad la calcula el servidor a partir de su nivel de fidelidad.
export function unirseListaEsperaPublica(args: {
  slug: string;
  telefono: string;
  nombre: string;
  servicioId?: string | null;
  profesionalId?: string | null;
  franja?: 'manana' | 'tarde' | 'cualquiera';
  desde?: string | null;
  hasta?: string | null;
  consentimientoDatos?: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  return escribir<{ ok: boolean; error?: string }>('lista_espera_unirse_publica', {
    p_slug: args.slug,
    p_telefono: args.telefono,
    p_cliente_nombre: args.nombre,
    p_servicio_id: args.servicioId ?? null,
    p_profesional_id: args.profesionalId ?? null,
    p_franja: args.franja ?? 'cualquiera',
    p_desde: args.desde ?? null,
    p_hasta: args.hasta ?? null,
    p_consentimiento_datos: args.consentimientoDatos ?? true,
  });
}

// --- Resenas (C3) ---
export interface ResenaItem {
  puntuacion: number;
  comentario: string | null;
  autor: string | null;
  fecha: string;
  verificada?: boolean; // true si la resena esta atada a una cita real (visita verificada)
  // Grupo "salon" (ver SCORE_FIELDS en app/(tabs)/resenas.web.tsx). El grupo
  // "mecha" NO viaja al portal publico: es el cliente valorando Mecha como
  // software, no al salon.
  trato?: number | null; // salon_trato_puntuacion
  productos?: number | null; // salon_productos_puntuacion
  profesional?: string | null; // nombre de quien atendio
  profesional_puntuacion?: number | null;
  servicio?: string | null; // nombre del servicio de la cita
}
export interface ResenaResumen {
  media: number;
  total: number;
  verificadas?: number; // cuantas de las visibles provienen de una visita verificada
  distribucion?: Record<string, number>; // reparto real de 5 a 1 estrellas
  ultimas: ResenaItem[];
}

// Media, total y ultimas resenas visibles del negocio (por slug). null si el portal no existe.
export async function getResenasPublicas(slug: string): Promise<ResenaResumen | null> {
  return (await leer<ResenaResumen | null>('resenas_publicas', { p_slug: slug })) ?? null;
}

// Crea una resena (anon) para el negocio del slug. La RPC no pide captcha: se defiende con su
// propio tope por IP y por salon. El portal antiguo resolvia uno y lo tiraba sin usarlo.
export function crearResenaPublica(args: {
  slug: string;
  puntuacion: number;
  comentario?: string;
  autorNombre?: string;
  profesionalId?: string | null;
  servicioId?: string | null;
  mechaPuntuacion?: number | null;
  mechaComentario?: string | null;
  salonTrato?: number | null;
  salonProductos?: number | null;
  mechaFacilidad?: number | null;
  mechaDisponibilidad?: number | null;
  mechaPagos?: number | null;
  mechaMejora?: string | null;
  profesionalPuntuacion?: number | null;
  profesionalComentario?: string | null;
}): Promise<{ id: string }> {
  return escribir<{ id: string }>('crear_resena_publica', {
    p_slug: args.slug,
    p_puntuacion: args.puntuacion,
    p_comentario: args.comentario ?? null,
    p_autor_nombre: args.autorNombre ?? null,
    p_profesional_id: args.profesionalId ?? null,
    p_servicio_id: args.servicioId ?? null,
    p_mecha_puntuacion: args.mechaPuntuacion ?? null,
    p_mecha_comentario: args.mechaComentario ?? null,
    p_salon_trato_puntuacion: args.salonTrato ?? null,
    p_salon_productos_puntuacion: args.salonProductos ?? null,
    p_mecha_facilidad_puntuacion: args.mechaFacilidad ?? null,
    p_mecha_disponibilidad_puntuacion: args.mechaDisponibilidad ?? null,
    p_mecha_pagos_puntuacion: args.mechaPagos ?? null,
    p_mecha_mejora_comentario: args.mechaMejora ?? null,
    p_profesional_puntuacion: args.profesionalPuntuacion ?? null,
    p_profesional_comentario: args.profesionalComentario ?? null,
  });
}

// --- Gestion de la cita por el cliente (ver / cancelar / modificar) ---
// Las RPC exigen el par (cita_id + telefono del titular) como prueba de propiedad, asi que
// funcionan desde el portal anonimo con el cita_id del enlace de confirmacion, sin abrir
// SELECT a nadie. Alimentan la pagina /app/cita/[id].

export interface CitaPublica {
  ok: boolean;
  motivo?: 'portal' | 'no_encontrada';
  cita_id: string;
  cliente_id?: string;
  consiente_ia?: boolean;
  estado: 'pendiente' | 'confirmada' | 'cancelada' | 'completada' | 'no_presentada';
  servicio_id: string | null;
  servicio: string;
  categoria_nombre: string;
  categoria_color: string;
  profesional_id: string | null;
  profesional: string;
  inicio: string;
  fin: string;
  salon: string;
  slug: string;
  es_oferta_espera: boolean;
  deposito_requerido: boolean;
  deposito_pagado: boolean;
  cancelable: boolean;
  cancelacion_horas: number;
  fuera_de_plazo: boolean;
  // La visita entera, si es una cadena de servicios. Lo anade la migracion gestion_de_citas_encadenadas.
  tramos?: { cita_id: string; servicio_id: string; servicio: string; inicio: string; fin: string }[] | null;
  // Token del enlace de pago, si la senal sigue pendiente. Lo anade esa misma migracion.
  pago_token?: string | null;
  // A domicilio (migracion domicilio_en_el_portal). La direccion solo llega a quien trae el telefono.
  domicilio?: boolean | null;
  domicilio_direccion?: string | null;
  domicilio_tarifa?: number | string | null;
}

// Datos de una cita gated por (cita_id + telefono). ok=false si el par no casa.
export function getCitaPublica(slug: string, citaId: string, telefono: string): Promise<CitaPublica> {
  return leer<CitaPublica>('cita_publica', { p_slug: slug, p_cita_id: citaId, p_telefono: telefono });
}

export interface ConfirmarOfertaResult {
  ok: boolean;
  cita_id?: string;
  needs_payment?: boolean; // la oferta pide senal -> redirigir a /app/pago/{pago_token}
  pago_token?: string;     // token opaco del enlace de pago (cuando needs_payment)
  error?: 'oferta_no_disponible' | 'telefono_no_coincide';
}

// Confirma una cita ofrecida por la lista de espera (gated por par cita+telefono).
// Si pide senal, devuelve needs_payment=true (la pagina redirige a la pasarela).
export function confirmarCitaOferta(citaId: string, telefono: string): Promise<ConfirmarOfertaResult> {
  return escribir<ConfirmarOfertaResult>('confirmar_cita_oferta', { p_cita_id: citaId, p_telefono: telefono });
}

export interface ResponderPropuestaResult {
  ok: boolean;
  // true = el cliente acepto y la cita se adelanto; false = la rechazo.
  aceptada?: boolean;
  // Nuevo inicio (ISO) cuando se acepta. Sirve para confirmarle la nueva hora.
  inicio?: string;
  // Mensaje en español listo para mostrar si la propuesta no se pudo resolver
  // (telefono que no casa, expirada, o la cita subyacente ya se movio).
  error?: string;
  // Estado de la propuesta si fallo (caducada, cancelada...). Informativo.
  estado?: string;
}

// Responde a una propuesta de cambio de hora (citas_propuestas_cambio) hecha por
// el salon desde el organizador. Anon-callable como el resto del portal: la
// prueba de propiedad es el telefono (normalizar_telefono), igual que en
// confirmar_cita_oferta. Si acepta, la RPC adelanta la cita y libera el hueco
// retenido (bloqueos_profesional.tipo='reserva_temporal').
export async function responderPropuestaCambio(args: {
  slug: string;
  propuestaId: string;
  telefono: string;
  acepta: boolean;
}): Promise<ResponderPropuestaResult> {
  const datos = await escribir<ResponderPropuestaResult | null>('responder_propuesta_cambio', {
    p_slug: args.slug,
    p_propuesta_id: args.propuestaId,
    p_telefono: args.telefono,
    p_acepta: args.acepta,
  });
  return datos ?? { ok: false };
}

export interface CancelarCitaResult {
  ok: boolean;
  cita_id: string;
  estado: 'cancelada';
  fuera_de_plazo: boolean; // true si se cancela dentro de la ventana de cancelacion del servicio
  cancelacion_horas: number;
}

// Cancela la cita del titular. Lanza si el (cita_id, telefono) no casan o ya paso / no es cancelable.
export function cancelarCitaPublica(args: {
  slug: string;
  citaId: string;
  telefono: string;
  motivo?: string;
}): Promise<CancelarCitaResult> {
  return escribir<CancelarCitaResult>('cancelar_cita_publica', {
    p_slug: args.slug,
    p_cita_id: args.citaId,
    p_telefono: args.telefono,
    p_motivo: args.motivo ?? null,
    p_canal: 'web',
  });
}

export interface ModificarCitaResult {
  ok: boolean;
  cita_id: string;
  inicio: string;
  fin: string;
  profesional_id: string;
}

// Reagenda la cita del titular. El servidor revalida antelacion / horario / solape / bloqueo.
export function modificarCitaPublica(args: {
  slug: string;
  citaId: string;
  telefono: string;
  nuevoInicioISO: string;
  nuevoProfesionalId?: string | null;
}): Promise<ModificarCitaResult> {
  return escribir<ModificarCitaResult>('modificar_cita_publica', {
    p_slug: args.slug,
    p_cita_id: args.citaId,
    p_telefono: args.telefono,
    p_nuevo_inicio: args.nuevoInicioISO,
    p_nuevo_profesional_id: args.nuevoProfesionalId ?? null,
    p_canal: 'web',
  });
}

// Actualiza el consentimiento de IA de un cliente.
// Desde fuera del software hay que traer el telefono de la clienta: es la misma
// prueba de que la cita es tuya que se pide para verla o cancelarla. Sin el, el
// servidor rechaza el cambio (antes bastaba con conocer el UUID).
export async function actualizarConsentimientoIa(args: {
  clienteId: string;
  consentimiento: boolean;
  origen: 'portal' | 'autogestion' | 'staff';
  telefono?: string;
}): Promise<void> {
  await escribir<null>('actualizar_consentimiento_ia', {
    p_cliente_id: args.clienteId,
    p_consentimiento: args.consentimiento,
    p_origen: args.origen,
    p_telefono: args.telefono ?? null,
  });
}

// --- Pagos -------------------------------------------------------------------------------------
export interface PagoInfo {
  ok: boolean;
  motivo?: string;
  tipo?: 'senal' | 'total' | string;
  salon?: string;
  logo_url?: string | null;
  marca?: MarcaNegocio | null;
  servicio?: string;
  inicio?: string;
  importe_cents?: number;
  estado?: string;
  cobrada?: boolean;
  senal_pagada?: boolean;
  fianza?: boolean;
  cancelacion_horas?: number;
  requiere_datos?: boolean;
  propinas_activo?: boolean;
  propinas_sugeridas?: number[];
}

export function getPagoInfo(token: string): Promise<PagoInfo> {
  return leer<PagoInfo>('pago_info_publica', { p_token: token });
}

export function completarDatosPago(args: {
  token: string;
  nombre: string;
  telefono: string;
  email?: string;
  acepto: boolean;
}): Promise<{ ok: boolean; motivo?: string }> {
  return escribir<{ ok: boolean; motivo?: string }>('completar_datos_pago_publico', {
    p_token: args.token,
    p_nombre: args.nombre,
    p_telefono: args.telefono,
    p_email: args.email || null,
    p_acepto: args.acepto,
  });
}

export interface RespuestaCheckout {
  checkout_url?: string;
  ya_pagado?: boolean;
  redsys?: { url: string; params: Record<string, string> };
  error?: string;
}

// Las dos abren el pago en la pasarela del salon. Nunca en otra: sin pasarela contestan
// `pasarela_no_configurada` y hay que decirselo a quien iba a pagar.
export function crearCheckoutSenal(cuerpo: { token: string; success_url: string; cancel_url: string }) {
  return llamarEdge<RespuestaCheckout>('crear-checkout-senal', cuerpo);
}

export function crearCheckoutCobro(cuerpo: { token: string; success_url: string; cancel_url: string; propina_cents?: number }) {
  return llamarEdge<RespuestaCheckout>('crear-checkout-cobro', cuerpo);
}

// --- Presupuestos -------------------------------------------------------------------------------
export type TipoMensaje = 'mensaje' | 'rechazo' | 'cambio';

export interface PresupuestoLinea {
  nombre: string;
  precio_cents: number;
  cantidad: number;
}

export interface PresupuestoMensaje {
  autor: 'cliente' | 'salon';
  tipo: TipoMensaje;
  cuerpo: string;
  created_at: string;
}

export interface PresupuestoPublico {
  ok: boolean;
  motivo?: string;
  numero: number | null;
  estado: string;
  titulo: string | null;
  notas: string | null;
  contacto_nombre: string | null;
  total_cents: number;
  valido_hasta: string | null;
  created_at: string;
  lineas: PresupuestoLinea[];
  mensajes: PresupuestoMensaje[];
  salon: { nombre: string; logo_url: string | null; color: string; slug: string | null; direccion: string | null; telefono: string | null; marca?: MarcaNegocio | null };
  aceptable: boolean;
  aceptado: boolean;
  cobrado: boolean;
  caducado: boolean;
}

export function getPresupuesto(token: string): Promise<PresupuestoPublico> {
  return leer<PresupuestoPublico>('presupuesto_publico', { p_token: token });
}

export function aceptarPresupuesto(token: string): Promise<{ ok: boolean; motivo?: string }> {
  return escribir<{ ok: boolean; motivo?: string }>('aceptar_presupuesto_publico', { p_token: token });
}

export function enviarMensajePresupuesto(token: string, tipo: TipoMensaje, cuerpo: string) {
  return escribir<{ ok: boolean; motivo?: string; mensaje_id?: string }>('presupuesto_enviar_mensaje_publico', {
    p_token: token,
    p_tipo: tipo,
    p_cuerpo: cuerpo,
  });
}

// --- Contacto -----------------------------------------------------------------------------------
export interface NegocioContacto {
  ok: boolean;
  nombre?: string;
  logo_url?: string | null;
  color?: string;
  slug?: string;
  direccion?: string | null;
  telefono?: string | null;
  marca?: MarcaNegocio | null;
}

export function getNegocioContacto(slug: string): Promise<NegocioContacto> {
  return leer<NegocioContacto>('negocio_contacto_publico', { p_slug: slug });
}

export function enviarMensajeContacto(args: { slug: string; nombre: string; telefono?: string; email?: string; cuerpo: string }) {
  return escribir<{ ok: boolean; motivo?: string; mensaje_id?: string }>('enviar_mensaje_contacto_publico', {
    p_slug: args.slug,
    p_nombre: args.nombre,
    p_telefono: args.telefono ?? '',
    p_email: args.email ?? '',
    p_cuerpo: args.cuerpo,
  });
}

// Avisar al salon de que tiene un mensaje en la Bandeja. Si falla, el mensaje ya esta guardado.
export async function notificarBandeja(mensajeId: string): Promise<void> {
  await llamarEdge('notificar-bandeja', { mensaje_id: mensajeId }).catch(() => undefined);
}
