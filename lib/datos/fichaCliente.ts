// Lo que se carga al abrir la ficha de una clienta. Cada parte es una consulta pequena y propia:
// antes la pantalla bajaba al entrar TODAS las citas y TODAS las fichas de color del salon.
//
// Las claves empiezan por el nombre de la tabla: asi cualquier escritura invalida lo guardado
// (ver lib/datos/queryClient.ts).
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { BonoFicha, CitaFicha, CobroFicha, FichaColor, PruebaAlergia } from '@/lib/clientes/ficha';
import type { Conversacion } from '@/lib/bandeja';
import { mismoTelefono } from '@/lib/clientes/telefono';

export interface ClienteCompleto {
  id: string;
  negocio_id: string;
  nombre: string;
  telefono: string | null;
  email: string | null;
  fecha_nacimiento: string | null;
  notas: string | null;
  alergias: string | null;
  canal_preferido: string | null;
  bebida_preferida: string | null;
  sensibilidades_cuero: string | null;
  idioma: string | null;
  etiquetas: string[] | null;
  bloqueado: boolean;
  bloqueo_motivo: string | null;
  deposito_perfil_override: string | null;
  nivel_fidelizacion_override: string | null;
  consiente_ia: boolean;
  consiente_ia_origen: string | null;
  consiente_ia_fecha: string | null;
  como_nos_conocio?: string | null;
}

export function useCliente(negocioId: string, id: string) {
  return useQuery({
    queryKey: ['clientes', negocioId, id],
    queryFn: async () => {
      const { data, error } = await supabase.from('clientes').select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      return data as ClienteCompleto | null;
    },
  });
}

const COLS_CITA =
  'id, inicio, fin, estado, servicio_id, profesional_id, notas, importe_final, cobro_id, canal, motivo_cancelacion, ' +
  'formula_producto, formula_tono, formula_tiempo_min, formula_resultado, formula_notas';

export function useCitasCliente(negocioId: string, id: string) {
  return useQuery({
    queryKey: ['citas', negocioId, 'cliente', id],
    queryFn: async () => {
      const { data, error } = await supabase.from('citas').select(COLS_CITA)
        .eq('negocio_id', negocioId).eq('cliente_id', id).order('inicio', { ascending: false }).limit(1000);
      if (error) throw error;
      return (data ?? []) as unknown as CitaFicha[];
    },
  });
}

export function useFichasColor(negocioId: string, id: string) {
  return useQuery({
    queryKey: ['fichas_tecnicas_color', negocioId, id],
    queryFn: async () => {
      const { data, error } = await supabase.from('fichas_tecnicas_color').select('*')
        .eq('negocio_id', negocioId).eq('cliente_id', id).order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as FichaColor[];
    },
  });
}

export function usePruebasAlergia(negocioId: string, id: string) {
  return useQuery({
    queryKey: ['pruebas_alergia', negocioId, id],
    queryFn: async () => {
      const { data, error } = await supabase.from('pruebas_alergia').select('id, solicitada_at, realizada_at, resultado, nota')
        .eq('negocio_id', negocioId).eq('cliente_id', id).order('solicitada_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as PruebaAlergia[];
    },
  });
}

/** Cobros y sus lineas. La RLS deja al equipo ver solo los suyos: el total fiable lo da la cartera. */
export function useCobrosCliente(negocioId: string, id: string) {
  return useQuery({
    queryKey: ['cobros', negocioId, 'cliente', id],
    queryFn: async () => {
      const { data, error } = await supabase.from('cobros')
        .select('id, cita_id, cobrado_at, profesional_id, total_cents, propina_cents')
        .eq('cliente_id', id).eq('estado', 'completado').order('cobrado_at', { ascending: false }).limit(500);
      if (error) throw error;
      const cobros = data ?? [];
      if (cobros.length === 0) return [] as CobroFicha[];
      const { data: lineas, error: e2 } = await supabase.from('cobro_lineas')
        .select('cobro_id, nombre, precio_cents, cantidad, tipo').in('cobro_id', cobros.map((c) => c.id));
      if (e2) throw e2;
      const porCobro = new Map<string, CobroFicha['lineas']>();
      for (const l of lineas ?? []) {
        const lista = porCobro.get(l.cobro_id) ?? [];
        lista.push({ nombre: l.nombre, precio_cents: l.precio_cents, cantidad: l.cantidad, tipo: l.tipo });
        porCobro.set(l.cobro_id, lista);
      }
      return cobros.map((c) => ({ ...c, lineas: porCobro.get(c.id) ?? [] })) as CobroFicha[];
    },
  });
}

export interface SesionBono { id: string; numero: number; prevista_para: string | null; consumida_at: string | null }
export type BonoConSesiones = BonoFicha & { sesiones: SesionBono[] };

export function useBonos(negocioId: string, id: string) {
  return useQuery({
    queryKey: ['bonos', negocioId, id],
    queryFn: async () => {
      const { data, error } = await supabase.from('bonos')
        .select('id, sesiones_totales, sesiones_disponibles, precio_cents, fecha_caducidad, estado, servicios(nombre), bono_sesiones(id, numero, prevista_para, consumida_at)')
        .eq('cliente_id', id).order('created_at', { ascending: false });
      if (error) throw error;
      return ((data ?? []) as unknown as (Omit<BonoConSesiones, 'servicio' | 'sesiones'> & { servicios: { nombre: string } | null; bono_sesiones: SesionBono[] | null })[])
        .map((b) => ({ ...b, servicio: b.servicios?.nombre ?? null, sesiones: [...(b.bono_sesiones ?? [])].sort((x, y) => x.numero - y.numero) })) as BonoConSesiones[];
    },
  });
}

export interface Recompensa { id: string; nombre: string; umbral_visitas: number }
export interface Canje { id: string; recompensa_id: string; canjeado_en: string; estado: string }

export function useRecompensas(negocioId: string, id: string) {
  return useQuery({
    queryKey: ['recompensas_canjeadas', negocioId, id],
    queryFn: async () => {
      const [{ data: r, error: e1 }, { data: c, error: e2 }] = await Promise.all([
        supabase.rpc('obtener_recompensas_negocio', { p_negocio_id: negocioId, p_solo_activas: true }),
        supabase.from('recompensas_canjeadas').select('id, recompensa_id, canjeado_en, estado')
          .eq('cliente_id', id).eq('negocio_id', negocioId).in('estado', ['canjeado', 'usado']),
      ]);
      if (e1) throw e1;
      if (e2) throw e2;
      const lista = (r as { ok?: boolean; recompensas?: Recompensa[] } | null)?.recompensas ?? [];
      return { recompensas: [...lista].sort((a, b) => a.umbral_visitas - b.umbral_visitas), canjes: (c ?? []) as Canje[] };
    },
  });
}

export interface Consentimiento { tipo: string; aceptado: boolean; revocado: boolean | null; fecha: string; metodo_obtencion: string | null }

export function useConsentimientos(negocioId: string, id: string) {
  return useQuery({
    queryKey: ['consentimientos_cliente', negocioId, id],
    queryFn: async () => {
      const { data, error } = await supabase.from('consentimientos_cliente').select('tipo, aceptado, revocado, fecha, metodo_obtencion')
        .eq('cliente_id', id).order('fecha', { ascending: false });
      if (error) throw error;
      // Es un registro: el estado de cada tipo es su ultima fila.
      const estado = new Map<string, Consentimiento>();
      for (const r of (data ?? []) as Consentimiento[]) if (!estado.has(r.tipo)) estado.set(r.tipo, r);
      return estado;
    },
  });
}

export interface FotoCliente { id: string; storage_path: string; url: string; nota: string | null; created_at: string }

export function useFotos(negocioId: string, id: string) {
  return useQuery({
    queryKey: ['cliente_fotos', negocioId, id],
    // Las URL firmadas caducan a los 15 minutos: se piden de nuevo antes de eso.
    staleTime: 10 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.from('cliente_fotos').select('id, storage_path, nota, created_at')
        .eq('cliente_id', id).order('created_at', { ascending: false });
      if (error) throw error;
      const filas = data ?? [];
      const rutas = filas.map((f) => f.storage_path).filter(Boolean);
      if (rutas.length === 0) return [] as FotoCliente[];
      const { data: firmadas, error: e2 } = await supabase.storage.from('cliente-fotos').createSignedUrls(rutas, 900);
      if (e2) throw e2;
      const porRuta = new Map((firmadas ?? []).map((s) => [s.path, s.signedUrl]));
      return filas.map((f) => ({ ...f, url: porRuta.get(f.storage_path) ?? '' })).filter((f) => f.url) as FotoCliente[];
    },
  });
}

export function useConversacionesCliente(negocioId: string, id: string, telefono: string | null) {
  return useQuery({
    queryKey: ['conversaciones', negocioId, 'cliente', id],
    queryFn: async () => {
      const { data, error } = await supabase.from('conversaciones').select('*, presupuestos(id, numero, estado, total_cents)')
        .eq('negocio_id', negocioId).order('ultimo_mensaje_at', { ascending: false }).limit(200);
      if (error) throw error;
      // Un mensaje de la pagina de contacto no siempre llega atado a la ficha: se reconoce por el telefono.
      return ((data ?? []) as unknown as Conversacion[]).filter((c) => c.cliente_id === id || (!c.cliente_id && mismoTelefono(c.contacto_telefono, telefono)));
    },
  });
}

export interface NotaInterna { id: string; contenido: string; created_at: string }

export function useNotasInternas(negocioId: string, id: string, activo: boolean) {
  return useQuery({
    queryKey: ['notas_internas_cliente', negocioId, id],
    enabled: activo,
    queryFn: async () => {
      const { data, error } = await supabase.from('notas_internas_cliente').select('id, contenido, created_at')
        .eq('negocio_id', negocioId).eq('cliente_id', id).order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as NotaInterna[];
    },
  });
}

export interface ConfigFicha { catalogoAlergias: string[]; plantillasNota: { nombre: string; texto: string }[] }

export function useConfigFicha(negocioId: string) {
  return useQuery({
    queryKey: ['negocio_config', negocioId, 'ficha'],
    queryFn: async () => {
      const { data, error } = await supabase.from('negocio_config').select('config').eq('negocio_id', negocioId).maybeSingle();
      if (error) throw error;
      const cfg = (data?.config && typeof data.config === 'object' ? data.config : {}) as Record<string, unknown>;
      return {
        catalogoAlergias: Array.isArray(cfg.catalogoAlergias) ? (cfg.catalogoAlergias as string[]) : [],
        plantillasNota: Array.isArray(cfg.plantillasNota) ? (cfg.plantillasNota as ConfigFicha['plantillasNota']) : [],
      } as ConfigFicha;
    },
  });
}

/** Guarda una alergia en el catalogo del salon sin pisar el resto de la configuracion. */
export async function anadirAlergiaAlCatalogo(negocioId: string, termino: string): Promise<void> {
  const { data, error } = await supabase.from('negocio_config').select('config').eq('negocio_id', negocioId).maybeSingle();
  if (error) throw error;
  const cfg = (data?.config && typeof data.config === 'object' ? data.config : {}) as Record<string, unknown>;
  const actual = Array.isArray(cfg.catalogoAlergias) ? (cfg.catalogoAlergias as string[]) : [];
  if (actual.some((a) => a.toLowerCase() === termino.toLowerCase())) return;
  const { error: e2 } = await supabase.from('negocio_config').upsert(
    { negocio_id: negocioId, config: { ...cfg, catalogoAlergias: [...actual, termino] }, updated_at: new Date().toISOString() },
    { onConflict: 'negocio_id' },
  );
  if (e2) throw e2;
}

export function useNiveles(negocioId: string) {
  return useQuery({
    queryKey: ['niveles_fidelizacion', negocioId],
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.from('niveles_fidelizacion').select('id, nombre').eq('negocio_id', negocioId).eq('activo', true).order('orden');
      if (error) throw error;
      return (data ?? []) as { id: string; nombre: string }[];
    },
  });
}
