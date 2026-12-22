// Todo lo que la agenda necesita del servidor. Sale del useEffect que vivia en
// AgendaCalendar.web.tsx con el mismo reparto: lo que casi no cambia va por la cache
// compartida (lib/datos) y las citas se piden por ventana alrededor del dia visible.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { getUserProfile } from '@/lib/auth';
import { useCalendarRefresh } from '@/lib/calendarContext';
import { useCitasRealtime } from '@/lib/hooks/useCitasRealtime';
import { NEGOCIO_ID_FALLBACK } from '@/lib/constants';
import { cacheado } from '@/lib/datos/cacheado';
import { claves, FRESCURA } from '@/lib/datos/queryClient';
import { listarServicios, listarProfesionales } from '@/lib/datos/catalogo';
import {
  clavesConfig,
  leerNegocioConfig,
  listarBloqueos,
  listarCategorias,
  listarCierres,
  listarHorariosProfesional,
  listarNegocioHorarios,
} from '@/lib/datos/configuracionSalon';
import { leerAjustesAgenda, AJUSTES_POR_DEFECTO, type AjustesAgenda } from '@/lib/agenda/ajustes';
import { aplicarOrden } from '@/lib/agenda/columnas';

// cobrada/cobro_id: sin ellos el detalle ofrece cobrar otra vez lo ya cobrado.
// solape_forzado: distingue una cita puesta encima a proposito de una doble reserva.
// deposito_*: una cita con señal sin pagar no esta segura todavia.
// created_at: la cola del dia enseña desde cuando espera una reserva.
// domicilio/traslado_*: el trayecto de una cita a domicilio ocupa al profesional y se pinta.
const COLUMNAS_CITA =
  'id, inicio, fin, fin_activa, fin_espera, estado, profesional_id, servicio_id, cliente_id, notas, confirmada_cliente, confirmada_at, formula_producto, formula_tono, formula_tiempo_min, formula_resultado, formula_notas, oculta_en_calendario, grupo_id, orden_en_grupo, serie_id, cobrada, cobro_id, solape_forzado, deposito_requerido, deposito_pagado, created_at, domicilio, domicilio_direccion, domicilio_tarifa, traslado_antes_min, traslado_despues_min, cita_fases(id, orden, tipo, inicio, fin, profesional_id, recurso_tipo, etiqueta, iniciada_at, cerrada_at)';

const claveOrden = (negocioId: string) => `agenda:ordenProf:${negocioId}`;

function ordenGuardado(negocioId: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(claveOrden(negocioId)) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export interface ConfigAgenda {
  recolocarRetraso: boolean;
  avisarRetraso: boolean;
  /** 'manual': las reservas online esperan a que el salon las confirme. */
  confirmacionModo?: string;
  limites: { maxAdelantoMin?: number; umbralHuecoMin?: number; margenReaccionMin?: number };
}

export function useDatosAgenda(fecha: Date, verCanceladas: boolean) {
  const { refreshTrigger, triggerRefresh } = useCalendarRefresh();
  const qc = useQueryClient();
  const conCache = useCallback(
    <T,>(clave: readonly unknown[], fn: () => Promise<T>) => cacheado(qc, clave, fn, FRESCURA.referencia),
    [qc],
  );

  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState(false);
  const [negocioId, setNegocioId] = useState(NEGOCIO_ID_FALLBACK);
  const [perfil, setPerfil] = useState<any | null>(null);
  const [citas, setCitas] = useState<any[]>([]);
  const [profesionales, setProfesionales] = useState<any[]>([]);
  const [servicios, setServicios] = useState<any[]>([]);
  const [categorias, setCategorias] = useState<any[]>([]);
  const [clientes, setClientes] = useState<any[]>([]);
  const [bloqueos, setBloqueos] = useState<any[]>([]);
  const [horarios, setHorarios] = useState<any[]>([]);
  const [horariosProf, setHorariosProf] = useState<any[]>([]);
  const [cierres, setCierres] = useState<{ fecha: string; motivo: string | null }[]>([]);
  const [propuestas, setPropuestas] = useState<any[]>([]);
  const [ajustes, setAjustes] = useState<AjustesAgenda>(AJUSTES_POR_DEFECTO);
  const [config, setConfig] = useState<ConfigAgenda>({ recolocarRetraso: true, avisarRetraso: true, limites: {} });

  const fechaRef = useRef(fecha);
  fechaRef.current = fecha;
  const ventana = useRef<{ desde: Date; hasta: Date } | null>(null);

  useEffect(() => {
    let vivo = true;
    async function cargar() {
      try {
        const profile = await getUserProfile();
        const negocio = profile?.negocio_id || NEGOCIO_ID_FALLBACK;

        // Ventana alrededor del dia visible, y siempre incluyendo hoy. Nunca encoge:
        // al volver atras el calendario repintaba con menos citas.
        const centro = fechaRef.current;
        const ahora = new Date();
        const desde = new Date(Math.min(centro.getTime(), ahora.getTime()));
        desde.setDate(desde.getDate() - 60);
        desde.setHours(0, 0, 0, 0);
        const hasta = new Date(Math.max(centro.getTime(), ahora.getTime()));
        hasta.setDate(hasta.getDate() + 120);
        hasta.setHours(23, 59, 59, 999);
        const previa = ventana.current;
        if (previa) {
          if (previa.desde < desde) desde.setTime(previa.desde.getTime());
          if (previa.hasta > hasta) hasta.setTime(previa.hasta.getTime());
        }
        ventana.current = { desde, hasta };

        const traerCitas = async () => {
          let todas: any[] = [];
          let from = 0;
          const paso = 1000;
          while (true) {
            let q = supabase.from('citas').select(COLUMNAS_CITA).eq('negocio_id', negocio);
            // Las canceladas se filtran en servidor: el interruptor cambia la consulta.
            if (!verCanceladas) q = q.eq('oculta_en_calendario', false);
            const { data, error } = await q
              .gte('inicio', desde.toISOString())
              .lte('inicio', hasta.toISOString())
              .range(from, from + paso - 1);
            if (error) return { error, data: null };
            if (!data || data.length === 0) break;
            todas = todas.concat(data);
            if (data.length < paso) break;
            from += paso;
          }
          return { data: todas, error: null };
        };

        const [prof, cit, srv, clt, blo, cfg, cat, cie, hor, horProf, prop] = await Promise.all([
          conCache(claves.profesionales(negocio), () => listarProfesionales(negocio)),
          traerCitas(),
          conCache(claves.servicios(negocio), () => listarServicios(negocio)),
          supabase.from('clientes').select('id, nombre, telefono, alergias, fecha_nacimiento, etiquetas').eq('negocio_id', negocio),
          conCache(clavesConfig.bloqueos(negocio), () => listarBloqueos(negocio)),
          conCache(clavesConfig.negocioConfig(negocio), () => leerNegocioConfig(negocio)),
          conCache(clavesConfig.categorias(negocio), () => listarCategorias(negocio)),
          conCache(clavesConfig.cierres(negocio), () => listarCierres(negocio)),
          conCache(clavesConfig.negocioHorarios(negocio), () => listarNegocioHorarios(negocio)),
          // OJO: aqui dia_semana es 0 = DOMINGO, al reves que en negocio_horarios.
          conCache(clavesConfig.horariosProfesional(negocio), () => listarHorariosProfesional(negocio)),
          // Propuestas de cambio pendientes: dicen que una cita tiene un cambio en el aire.
          supabase.from('citas_propuestas_cambio').select('*').eq('negocio_id', negocio),
        ]);
        if (!vivo) return;

        const c = ((cfg as any)?.data ?? {}) as Record<string, any>;
        setAjustes(leerAjustesAgenda(c));
        setConfig({
          recolocarRetraso: c.recolocarRetraso !== false,
          avisarRetraso: c.notifRetrasoActiva !== false,
          confirmacionModo: c.confirmacionModo,
          limites: {
            maxAdelantoMin: c.agendaMaxAdelantoMin,
            umbralHuecoMin: c.agendaUmbralHuecoMin,
            margenReaccionMin: c.agendaMargenReaccionMin,
          },
        });
        setNegocioId(negocio);
        setPerfil(profile || null);
        setProfesionales(aplicarOrden((prof as any).data ?? [], ordenGuardado(negocio)));
        if (cit.error) setErrorCarga(true);
        else {
          setErrorCarga(false);
          setCitas(cit.data ?? []);
        }
        setServicios((srv as any).data ?? []);
        setCategorias((cat as any).data ?? []);
        setClientes(clt.data ?? []);
        setBloqueos((blo as any).data ?? []);
        setHorarios((hor as any).data ?? []);
        setHorariosProf((horProf as any).data ?? []);
        setCierres((cie as any).data ?? []);
        setPropuestas(prop.data ?? []);
        setCargando(false);
      } catch (e) {
        console.error('Error cargando la agenda:', e);
        if (vivo) {
          setErrorCarga(true);
          setCargando(false);
        }
      }
    }
    cargar();
    return () => {
      vivo = false;
    };
  }, [refreshTrigger, verCanceladas, conCache]);

  // Navegar cerca del borde de lo cargado recarga antes de enseñar un hueco vacio.
  useEffect(() => {
    const r = ventana.current;
    if (!r) return;
    const margen = 7 * 86400000;
    const t = fecha.getTime();
    if (t < r.desde.getTime() + margen || t > r.hasta.getTime() - margen) triggerRefresh();
  }, [fecha, triggerRefresh]);

  // Lo que reserva una clienta por el portal, o lo que agenda el asistente, aparece
  // en la pantalla de recepcion sin tocar nada.
  useCitasRealtime<any>({
    negocioId,
    verCanceladas,
    dentroDeVentana: useCallback((inicioISO: string | null | undefined) => {
      const r = ventana.current;
      if (!r || !inicioISO) return false;
      const t = new Date(inicioISO).getTime();
      return t >= r.desde.getTime() && t <= r.hasta.getTime();
    }, []),
    onCambio: setCitas,
  });

  const guardarOrden = useCallback(
    (ids: string[]) => {
      setProfesionales((prev) => aplicarOrden(prev, ids));
      try {
        localStorage.setItem(claveOrden(negocioId), JSON.stringify(ids));
      } catch {
        /* sin persistencia si el navegador la bloquea */
      }
    },
    [negocioId],
  );

  const propuestaPorCitaId = useMemo(() => {
    const m = new Map<string, any>();
    for (const p of propuestas) if (p?.estado === 'pendiente' && p.cita_id) m.set(p.cita_id, p);
    return m;
  }, [propuestas]);

  return {
    cargando,
    errorCarga,
    negocioId,
    perfil,
    citas,
    setCitas,
    profesionales,
    guardarOrden,
    servicios,
    categorias,
    clientes,
    bloqueos,
    horarios,
    horariosProf,
    cierres,
    propuestaPorCitaId,
    ajustes,
    config,
    triggerRefresh,
    qc,
  };
}
