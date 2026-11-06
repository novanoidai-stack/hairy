// Los datos del buscador, cargados ANTES de abrirlo. Es lo que hace posible responder en menos de
// 100 ms: al teclear no hay red, solo se recorre lo que ya esta en memoria.
//
// Consultas propias y no las de cada pantalla: aqui bastan cuatro columnas, y la cartera entera con
// notas y alergias pesa diez veces mas. Van paginadas porque PostgREST corta en 1.000 filas sin
// avisar: el salon mas grande ya va por 923 clientas y la que hiciera 1.001 no se encontraria nunca.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase, alEscribirEnTabla } from '@/lib/supabase';
import type { CitaBusqueda, ClienteBusqueda, ProfesionalBusqueda, ServicioBusqueda } from '@/lib/buscador/indice';

const PAGINA = 1000;
const TOPE_FILAS = 30000;
// La ventana de citas: lo que se busca es lo reciente y lo que viene, no el archivo entero.
const DIAS_ATRAS = 30;
const DIAS_ADELANTE = 120;
const CINCO_MINUTOS = 5 * 60 * 1000;

// El constructor de supabase-js solo se puede esperar: por eso aqui basta con PromiseLike.
type Pagina = (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: unknown }>;

async function todasLasFilas<T>(pedir: Pagina): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; desde < TOPE_FILAS; desde += PAGINA) {
    const { data, error } = await pedir(desde, desde + PAGINA - 1);
    if (error) throw error;
    const pagina = (data ?? []) as T[];
    filas.push(...pagina);
    if (pagina.length < PAGINA) break;
  }
  return filas;
}

const clave = {
  clientes: (n: string) => ['buscador', 'clientes', n] as const,
  citas: (n: string, p: string | null) => ['buscador', 'citas', n, p ?? 'todas'] as const,
  servicios: (n: string) => ['buscador', 'servicios', n] as const,
  profesionales: (n: string) => ['buscador', 'profesionales', n] as const,
};

export interface OpcionesDatos {
  negocioId: string | null;
  // Sin aceptar la privacidad no se cargan datos de clientas, igual que en sus pantallas.
  verClientes: boolean;
  // Rol sin agenda.ver_todas: solo sus propias citas, y ninguna si no se sabe quien es.
  soloPropias: boolean;
  usuarioId: string | null;
  identidadProfesionalId?: string | null;
  abierto: boolean;
}

export function useBuscadorDatos({ negocioId, verClientes, soloPropias, usuarioId, identidadProfesionalId, abierto }: OpcionesDatos) {
  const qc = useQueryClient();
  // Se espera a que la app termine de arrancar: el buscador no debe competir con la agenda por la
  // red. Si alguien lo abre antes, carga en ese momento.
  const [calentado, setCalentado] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const w = window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(() => setCalentado(true), { timeout: 2500 });
    else { const t = setTimeout(() => setCalentado(true), 1500); return () => clearTimeout(t); }
  }, []);
  const listo = !!negocioId && (calentado || abierto);
  const n = negocioId ?? '';

  const clientes = useQuery({
    queryKey: clave.clientes(n),
    enabled: listo && verClientes,
    staleTime: CINCO_MINUTOS,
    queryFn: () => todasLasFilas<ClienteBusqueda>((a, b) => supabase
      .from('clientes').select('id, nombre, telefono, email')
      .eq('negocio_id', n).order('nombre').order('id').range(a, b)),
  });

  const servicios = useQuery({
    queryKey: clave.servicios(n),
    enabled: listo,
    staleTime: CINCO_MINUTOS,
    queryFn: () => todasLasFilas<ServicioBusqueda>((a, b) => supabase
      .from('servicios').select('id, nombre, precio, duracion_activa_min, duracion_espera_min, activo')
      .eq('negocio_id', n).order('nombre').range(a, b)),
  });

  const profesionales = useQuery({
    queryKey: clave.profesionales(n),
    enabled: listo,
    staleTime: CINCO_MINUTOS,
    queryFn: () => todasLasFilas<ProfesionalBusqueda>((a, b) => supabase
      .from('profesionales').select('id, nombre, activo, profile_id')
      .eq('negocio_id', n).order('nombre').range(a, b)),
  });

  // En un dispositivo compartido manda quien se ha identificado, no la cuenta con la que se entro.
  const miProfesionalId = identidadProfesionalId
    ?? profesionales.data?.find((p) => p.profile_id === usuarioId)?.id
    ?? null;
  const soloProfesionalId = soloPropias ? miProfesionalId : null;
  const verCitas = !soloPropias || !!miProfesionalId;

  // Las citas no llevan frescura (ver lib/datos/queryClient.ts): se piden otra vez en cada apertura
  // y mientras tanto se busca sobre lo ultimo que habia.
  const citas = useQuery({
    queryKey: clave.citas(n, soloProfesionalId),
    enabled: listo && verClientes && verCitas,
    staleTime: 0,
    queryFn: () => {
      const hoy = new Date();
      const desde = new Date(hoy.getTime() - DIAS_ATRAS * 86400000).toISOString();
      const hasta = new Date(hoy.getTime() + DIAS_ADELANTE * 86400000).toISOString();
      return todasLasFilas<CitaBusqueda>((a, b) => {
        let q = supabase
          .from('citas')
          .select('id, inicio, fin, fin_activa, fin_espera, estado, cliente_id, servicio_id, profesional_id, grupo_id, cobrada, oculta_en_calendario')
          .eq('negocio_id', n).gte('inicio', desde).lte('inicio', hasta);
        if (soloProfesionalId) q = q.eq('profesional_id', soloProfesionalId);
        return q.order('inicio').order('id').range(a, b);
      });
    },
  });

  useEffect(() => {
    if (abierto && negocioId) void qc.invalidateQueries({ queryKey: ['buscador', 'citas', negocioId] });
  }, [abierto, negocioId, qc]);

  // Lo que se escribe en esta pestana se ve en el buscador sin esperar a los cinco minutos.
  useEffect(() => alEscribirEnTabla((tabla) => {
    if (!negocioId) return;
    if (tabla === 'clientes') void qc.invalidateQueries({ queryKey: clave.clientes(negocioId) });
    if (tabla === 'citas') void qc.invalidateQueries({ queryKey: ['buscador', 'citas', negocioId] });
    if (tabla === 'servicios') void qc.invalidateQueries({ queryKey: clave.servicios(negocioId) });
    if (tabla === 'profesionales') void qc.invalidateQueries({ queryKey: clave.profesionales(negocioId) });
  }), [negocioId, qc]);

  return useMemo(() => ({
    clientes: clientes.data ?? [],
    servicios: servicios.data ?? [],
    profesionales: profesionales.data ?? [],
    citas: verCitas ? (citas.data ?? []) : [],
    miProfesionalId,
    cargando: clientes.isLoading || citas.isLoading,
  }), [clientes.data, servicios.data, profesionales.data, citas.data, verCitas, miProfesionalId, clientes.isLoading, citas.isLoading]);
}

// --- Ultimas clientas abiertas -----------------------------------------------------------------
// Solo ids, nunca nombres: en un dispositivo compartido no se deja un rastro legible en el navegador.
const MAX_RECIENTES = 5;

export function useClientasRecientes(negocioId: string | null, usuario: string | null) {
  const claveLocal = negocioId && usuario ? `mecha-recientes:${negocioId}:${usuario}` : null;
  const [ids, setIds] = useState<string[]>([]);

  useEffect(() => {
    if (!claveLocal) { setIds([]); return; }
    try {
      const v = JSON.parse(localStorage.getItem(claveLocal) ?? '[]');
      setIds(Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
    } catch { setIds([]); }
  }, [claveLocal]);

  const anotar = useCallback((id: string) => {
    setIds((prev) => {
      const nuevo = [id, ...prev.filter((x) => x !== id)].slice(0, MAX_RECIENTES);
      if (claveLocal) { try { localStorage.setItem(claveLocal, JSON.stringify(nuevo)); } catch { /* modo privado */ } }
      return nuevo;
    });
  }, [claveLocal]);

  return { recientes: ids, anotar };
}
