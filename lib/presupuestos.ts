// Presupuestos: tipos, helpers de dinero y operaciones de datos compartidas
// (web + nativo). La generación de PDF vive aparte en `presupuestoPdf` (solo web).
import { supabase } from './supabase';
import { reportarError } from './reportarError';
import { alfa, DESIGN_TOKENS } from './designTokens';
import { aCentimos, formatEUR } from './dinero';

export type PresupuestoEstado =
  | 'borrador' | 'enviado' | 'aceptado' | 'rechazado' | 'caducado' | 'cobrado';

export interface PresupuestoLinea {
  id?: string;
  concepto_id?: string | null;
  nombre: string;
  precio_cents: number;
  cantidad: number;
  orden?: number;
}

export interface Presupuesto {
  id: string;
  negocio_id: string;
  numero: number | null;
  estado: PresupuestoEstado;
  cliente_id: string | null;
  contacto_nombre: string | null;
  contacto_telefono: string | null;
  contacto_email: string | null;
  profesional_id: string | null;
  titulo: string | null;
  notas: string | null;
  total_cents: number;
  valido_hasta: string | null;
  cita_id: string | null;
  cobro_id: string | null;
  token: string;
  pdf_path: string | null;
  whatsapp_solicitado: boolean;
  enviado_email_at: string | null;
  enviado_whatsapp_at: string | null;
  aceptado_at: string | null;
  created_at: string;
  lineas?: PresupuestoLinea[];
}

export interface Concepto {
  id: string;
  nombre: string;
  precio_cents: number;
  activo: boolean;
}

// Metadatos de estado para pintar chips de forma consistente con la marca.
export const ESTADO_META: Record<PresupuestoEstado, { label: string; color: string; bg: string }> = {
  borrador: { label: 'Borrador', color: DESIGN_TOKENS.textSecondary, bg: alfa(DESIGN_TOKENS.textSecondary, 0.12) },
  enviado: { label: 'Enviado', color: DESIGN_TOKENS.warning, bg: alfa(DESIGN_TOKENS.warning, 0.14) },
  aceptado: { label: 'Aceptado', color: DESIGN_TOKENS.success, bg: DESIGN_TOKENS.successSoft },
  rechazado: { label: 'Rechazado', color: DESIGN_TOKENS.danger, bg: alfa(DESIGN_TOKENS.danger, 0.12) },
  caducado: { label: 'Caducado', color: DESIGN_TOKENS.textTertiary, bg: alfa(DESIGN_TOKENS.textSecondary, 0.12) },
  cobrado: { label: 'Cobrado', color: DESIGN_TOKENS.primary, bg: DESIGN_TOKENS.primarySoft },
};

// ── Dinero (siempre en céntimos internamente) ──
export const eur = (cents: number): string => formatEUR(cents || 0);
// Pasa por aCentimos para entender "1.234,50": con parseFloat salia 1,23 €.
export const parseEurToCents = (s: string): number => Math.max(0, aCentimos(s) ?? 0);
export const lineasTotalCents = (lineas: PresupuestoLinea[]): number =>
  lineas.reduce((s, l) => s + (l.precio_cents || 0) * Math.max(1, l.cantidad || 1), 0);

// ── Operaciones de datos ──

export async function cargarConceptos(negocioId: string): Promise<Concepto[]> {
  const { data, error } = await supabase
    .from('presupuesto_conceptos')
    .select('id, nombre, precio_cents, activo')
    .eq('negocio_id', negocioId)
    .eq('activo', true)
    .order('nombre');
  if (error) {
    reportarError(error, { origen: 'app', tipo: 'operativo' });
    throw error;
  }
  return (data || []) as Concepto[];
}

// Guarda un concepto nuevo (o actualiza su precio) para reusarlo en el futuro.
export async function guardarConcepto(negocioId: string, nombre: string, precioCents: number): Promise<void> {
  const limpio = nombre.trim();
  if (!limpio) return;
  const { error } = await supabase
    .from('presupuesto_conceptos')
    .upsert({ negocio_id: negocioId, nombre: limpio, precio_cents: precioCents }, { onConflict: 'negocio_id,nombre' });
  if (error) {
    reportarError(error, { origen: 'app', tipo: 'operativo' });
  }
}

// Crea o actualiza un presupuesto + sus líneas. Devuelve el presupuesto guardado.
export async function guardarPresupuesto(params: {
  id?: string;
  negocioId: string;
  estado?: PresupuestoEstado;
  clienteId?: string | null;
  contactoNombre?: string | null;
  contactoTelefono?: string | null;
  contactoEmail?: string | null;
  profesionalId?: string | null;
  titulo?: string | null;
  notas?: string | null;
  validoHasta?: string | null;
  citaId?: string | null;
  /** Ha cambiado lo que la clienta acepto: su aceptacion ya no vale. */
  anularAceptacion?: boolean;
  lineas: PresupuestoLinea[];
}): Promise<Presupuesto> {
  const totalCents = lineasTotalCents(params.lineas);
  const cabecera = {
    negocio_id: params.negocioId,
    cliente_id: params.clienteId ?? null,
    contacto_nombre: params.contactoNombre ?? null,
    contacto_telefono: params.contactoTelefono ?? null,
    contacto_email: params.contactoEmail ?? null,
    profesional_id: params.profesionalId ?? null,
    titulo: params.titulo ?? null,
    notas: params.notas ?? null,
    valido_hasta: params.validoHasta ?? null,
    cita_id: params.citaId ?? null,
    total_cents: totalCents,
    ...(params.estado ? { estado: params.estado } : {}),
    ...(params.anularAceptacion ? { aceptado_at: null } : {}),
    modificado_at: new Date().toISOString(),
  };

  let presupuestoId = params.id;
  let lineasViejas: string[] = [];
  if (presupuestoId) {
    const { data: viejas, error: errViejas } = await supabase.from('presupuesto_lineas').select('id').eq('presupuesto_id', presupuestoId);
    if (errViejas) {
      reportarError(errViejas, { origen: 'app', tipo: 'operativo' });
      throw errViejas;
    }
    lineasViejas = (viejas ?? []).map((l) => l.id as string);
    const { error } = await supabase.from('presupuestos').update(cabecera).eq('id', presupuestoId);
    if (error) {
      reportarError(error, { origen: 'app', tipo: 'operativo' });
      throw error;
    }
  } else {
    const { data, error } = await supabase.from('presupuestos').insert(cabecera).select('id').single();
    if (error) {
      reportarError(error, { origen: 'app', tipo: 'operativo' });
      throw error;
    }
    presupuestoId = data!.id as string;
  }

  if (params.lineas.length > 0) {
    const filas = params.lineas.map((l, i) => ({
      presupuesto_id: presupuestoId,
      concepto_id: l.concepto_id ?? null,
      nombre: l.nombre.trim(),
      precio_cents: l.precio_cents,
      cantidad: Math.max(1, l.cantidad || 1),
      orden: i,
    }));
    const { error } = await supabase.from('presupuesto_lineas').insert(filas);
    if (error) {
      reportarError(error, { origen: 'app', tipo: 'operativo' });
      throw error;
    }
  }
  // Las viejas se borran despues de meter las nuevas: al reves, un fallo a medias dejaba un
  // presupuesto sin lineas, que ademas ya no se puede cobrar.
  if (lineasViejas.length > 0) {
    const { error } = await supabase.from('presupuesto_lineas').delete().in('id', lineasViejas);
    if (error) {
      reportarError(error, { origen: 'app', tipo: 'operativo' });
      throw error;
    }
  }

  const { data: full, error: e2 } = await supabase
    .from('presupuestos')
    .select('*')
    .eq('id', presupuestoId)
    .single();
  if (e2) {
    reportarError(e2, { origen: 'app', tipo: 'operativo' });
    throw e2;
  }
  return full as Presupuesto;
}

// Sube el PDF al bucket privado y guarda la ruta en el presupuesto.
export async function subirPresupuestoPdf(negocioId: string, presupuestoId: string, blob: Blob): Promise<string> {
  const path = `${negocioId}/${presupuestoId}.pdf`;
  const { error } = await supabase.storage
    .from('presupuestos')
    .upload(path, blob, { contentType: 'application/pdf', upsert: true });
  if (error) {
    reportarError(error, { origen: 'app', tipo: 'operativo' });
    throw error;
  }
  const { error: errUpd } = await supabase.from('presupuestos').update({ pdf_path: path }).eq('id', presupuestoId);
  if (errUpd) reportarError(errUpd, { origen: 'app', tipo: 'operativo' });
  return path;
}

const ERRORES_ENVIO: Record<string, string> = {
  sin_email: 'Este presupuesto no tiene correo de contacto. Añádelo y vuelve a enviarlo.',
  sin_pdf: 'Falta el PDF del presupuesto. Vuelve a intentarlo.',
  pdf_no_disponible: 'No se ha podido leer el PDF. Vuelve a intentarlo.',
  send_failed: 'El correo no ha salido. Vuelve a intentarlo en un momento.',
  smtp_not_configured: 'El envío de correo no está configurado. Usa WhatsApp o copia el enlace.',
};

// Dispara el correo branded con el PDF adjunto (edge function `enviar-presupuesto`). El propio edge
// pasa el presupuesto a enviado cuando el correo sale de verdad.
export async function enviarPresupuestoPorCorreo(presupuestoId: string): Promise<void> {
  const { data, error } = await supabase.functions.invoke('enviar-presupuesto', {
    body: { presupuesto_id: presupuestoId },
  });
  if (error) {
    reportarError(error, { origen: 'app', tipo: 'operativo' });
    // El motivo viene en el cuerpo de la respuesta; error.message siempre dice lo mismo.
    const cuerpo = await (error as { context?: { json?: () => Promise<{ error?: string }> } }).context?.json?.().catch(() => null);
    throw new Error(ERRORES_ENVIO[cuerpo?.error ?? ''] ?? 'No se ha podido enviar el correo. Vuelve a intentarlo.');
  }
  if (data && (data as any).sent === false) {
    const errObj = new Error(ERRORES_ENVIO[(data as any).error] ?? 'No se pudo enviar el correo.');
    reportarError(errObj, { origen: 'app', tipo: 'operativo' });
    throw errObj;
  }
}

const LOTE = 1000;

// Por lotes: una consulta sin rango se corta en 1000 filas sin avisar.
export async function cargarPresupuestos(negocioId: string): Promise<Presupuesto[]> {
  const filas: Presupuesto[] = [];
  for (let desde = 0; ; desde += LOTE) {
    const { data, error } = await supabase
      .from('presupuestos').select('*').eq('negocio_id', negocioId)
      .order('created_at', { ascending: false }).range(desde, desde + LOTE - 1);
    if (error) {
      reportarError(error, { origen: 'app', tipo: 'operativo' });
      throw error;
    }
    filas.push(...((data ?? []) as Presupuesto[]));
    if (!data || data.length < LOTE) return filas;
  }
}

export async function cargarLineas(presupuestoId: string): Promise<PresupuestoLinea[]> {
  const { data, error } = await supabase.from('presupuesto_lineas').select('*').eq('presupuesto_id', presupuestoId).order('orden');
  if (error) {
    reportarError(error, { origen: 'app', tipo: 'operativo' });
    throw error;
  }
  return (data ?? []) as PresupuestoLinea[];
}

export async function actualizarPresupuesto(id: string, cambios: Partial<Pick<
  Presupuesto, 'estado' | 'aceptado_at' | 'valido_hasta' | 'cita_id' | 'enviado_whatsapp_at'
>>): Promise<void> {
  const { error } = await supabase.from('presupuestos').update({ ...cambios, modificado_at: new Date().toISOString() }).eq('id', id);
  if (error) {
    reportarError(error, { origen: 'app', tipo: 'operativo' });
    throw error;
  }
}

export async function eliminarPresupuesto(id: string): Promise<void> {
  const { error } = await supabase.from('presupuestos').delete().eq('id', id);
  if (error) {
    reportarError(error, { origen: 'app', tipo: 'operativo' });
    throw error;
  }
}
