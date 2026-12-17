// Avisos operativos para "Busca o pide algo". Agrega senales de tres fuentes y las ordena por
// gravedad. Determinista: la deteccion la hace el RPC agenda_briefing (SQL); aqui solo se fusiona.
import { supabase } from '@/lib/supabase';
import { reportarError } from '@/lib/reportarError';
import { voz } from './negocio/voz';

export type SeveridadSenal = 'alta' | 'media' | 'baja';

export interface BriefingSignal {
  tipo: string;
  familia: 'operativa' | 'recuperar';
  severidad: SeveridadSenal;
  titulo: string;
  detalle: string;
  count: number;
  items: Array<Record<string, unknown>>;
  accion?: { tipo: string; label: string; payload: Record<string, unknown> } | null;
}

// Senales operativas del RPC agenda_briefing (senales_sin_pagar + bandeja_sin_responder).
// El RPC deriva negocio/rol del auth.uid(); scope 'self' oculta las de negocio.
export async function cargarSenalesOperativas(scope: 'all' | 'self'): Promise<BriefingSignal[]> {
  const { data, error } = await supabase.rpc('agenda_briefing', { p_scope: scope });
  if (error) {
    reportarError(error, { origen: 'app', tipo: 'operativo' });
    return [];
  }
  if (!Array.isArray(data)) return [];
  return data as BriefingSignal[];
}

// Clientes a recuperar: reusa clientes_en_riesgo_fuga() (ya existe, self-gated por auth.uid()).
// Solo tiene sentido a nivel de negocio: para scope profesional no se muestra.
export async function cargarClientesRecuperar(scope: 'all' | 'self'): Promise<BriefingSignal | null> {
  if (scope === 'self') return null;
  const { data, error } = await supabase.rpc('clientes_en_riesgo_fuga');
  if (error) {
    reportarError(error, { origen: 'app', tipo: 'operativo' });
    return null;
  }
  if (!Array.isArray(data) || data.length === 0) return null;
  return {
    tipo: 'clientes_a_recuperar',
    familia: 'recuperar',
    severidad: 'baja',
    titulo: 'Clientes a recuperar',
    detalle: `${data.length} ${data.length === 1 ? 'cliente lleva' : 'clientes llevan'} tiempo sin volver`,
    count: data.length,
    items: data.slice(0, 20) as Array<Record<string, unknown>>,
    accion: { tipo: 'ir_a', label: 'Ver clientes', payload: { destino: 'clientes', filtro: 'fuga' } },
  };
}

// No-show inminente (Sesion 7): citas de MANANA sin confirmar de clientas con
// riesgo medio/alto (RPC citas_riesgo_no_show, self-gated por auth.uid()). Chispa
// sugiere reforzar el recordatorio. Solo a nivel de negocio (scope all).
export async function cargarNoShowInminente(scope: 'all' | 'self'): Promise<BriefingSignal | null> {
  if (scope === 'self') return null;
  // Ventana: desde el inicio de manana hasta el inicio de pasado manana (hora local).
  const inicio = new Date();
  inicio.setHours(0, 0, 0, 0);
  inicio.setDate(inicio.getDate() + 1);
  const fin = new Date(inicio);
  fin.setDate(fin.getDate() + 1);
  const { data, error } = await supabase.rpc('citas_riesgo_no_show', {
    p_desde: inicio.toISOString(),
    p_hasta: fin.toISOString(),
  });
  if (error) {
    reportarError(error, { origen: 'app', tipo: 'operativo' });
    return null;
  }
  if (!Array.isArray(data) || data.length === 0) return null;
  return {
    tipo: 'no_show_inminente',
    familia: 'operativa',
    severidad: 'media',
    titulo: 'Posibles ausencias mañana',
    detalle: `${data.length} ${data.length === 1 ? voz('cita sin confirmar de una clienta', 'cita sin confirmar de un cliente') : voz('citas sin confirmar de clientas', 'citas sin confirmar de clientes')} con historial de no-show. Refuerza el recordatorio.`,
    count: data.length,
    items: data.slice(0, 20) as Array<Record<string, unknown>>,
    accion: { tipo: 'ir_a', label: 'Ver agenda de mañana', payload: { destino: 'agenda' } },
  };
}

const SEV_ORDEN: Record<SeveridadSenal, number> = { alta: 0, media: 1, baja: 2 };

// Lo mas grave primero. Lo que queda por poner en marcha ya no va aqui: lo lleva la lista de Inicio.
export function ordenarSenales(operativas: BriefingSignal[], recuperar: BriefingSignal | null): BriefingSignal[] {
  return [...operativas.filter((s) => s.count > 0), ...(recuperar ? [recuperar] : [])]
    .sort((a, b) => SEV_ORDEN[a.severidad] - SEV_ORDEN[b.severidad]);
}
