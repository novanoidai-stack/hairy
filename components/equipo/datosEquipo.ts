// Los datos de la pantalla de Equipo. Lo que hay aqui habla con Supabase; el calculo vive en lib/equipo.
//
// Al abrir solo se trae lo que hace falta para responder "quien hay hoy". Los numeros del mes se piden
// al abrir la ficha de una persona, filtrados por ella: antes se traian todas las citas y cobros del
// salon al entrar, para pintar cifras en cada tarjeta.
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase, IS_DEMO_MODE } from '@/lib/supabase';
import { getUserProfile, can, roleOf, type UserProfile } from '@/lib/auth';
import { NEGOCIO_ID_FALLBACK } from '@/lib/constants';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import { cargarCuentasEquipo, type CuentaEquipo } from '@/lib/equipoAccesos';
import { esActiva } from '@/lib/citasMetrics';
import { aFecha, deFecha, sumarDias, type Fecha } from '@/lib/equipo/fechas';
import { traerTodo } from '@/lib/equipo/numeros';
import type { FilaBloqueo } from '@/lib/equipo/ausencias';
import type { FilaCierre, FilaHorario, FilaSalon } from '@/lib/equipo/turnos';
import { local } from '@/lib/negocio/local';

export interface Persona {
  id: string;
  nombre: string;
  color: string;
  activo: boolean;
  categoria?: string | null;
  especialidades?: string[] | null;
  comision_pct?: number | null;
  tipo_relacion?: string | null;
  telefono?: string | null;
  email?: string | null;
  profile_id?: string | null;
  foto_perfil?: string | null;
  rol_acceso?: string | null;
}

export type DatosEquipo = {
  perfil: UserProfile | null;
  denegado: boolean;
  negocioId: string;
  salonNombre: string;
  gestiona: boolean;
  esProfesional: boolean;
  /** Fichas que puede ver: todas, o la suya si es profesional. */
  personas: Persona[];
  /** Todas las fichas activas, para elegir a varias en una ausencia. */
  horarios: FilaHorario[];
  salon: FilaSalon[];
  cierres: FilaCierre[];
  bloqueos: FilaBloqueo[];
  citasHoy: Record<string, number>;
  cuentas: Record<string, CuentaEquipo>;
  config: Record<string, unknown>;
};

const VACIO: Omit<DatosEquipo, 'perfil' | 'denegado' | 'negocioId' | 'salonNombre' | 'gestiona' | 'esProfesional'> = {
  personas: [], horarios: [], salon: [], cierres: [], bloqueos: [], citasHoy: {}, cuentas: {}, config: {},
};

const COLUMNAS_FICHA = 'id, nombre, color, activo, categoria, especialidades, comision_pct, tipo_relacion, telefono, email, profile_id, foto_perfil, rol_acceso';

/** Ausencias que tocan un rango de dias, de todo el salon o de una persona. */
export async function leerBloqueos(negocioId: string, desde: Fecha, hasta: Fecha, profesionalId?: string): Promise<FilaBloqueo[]> {
  const inicio = deFecha(desde).toISOString();
  const fin = deFecha(sumarDias(hasta, 1)).toISOString();
  return traerTodo<FilaBloqueo>((a, z) => {
    let q = supabase.from('bloqueos_profesional')
      .select('id, profesional_id, tipo, inicio, fin, motivo, recurrencia, recurrencia_padre_id')
      .eq('negocio_id', negocioId)
      .neq('tipo', 'reserva_temporal')
      .lt('inicio', fin)
      .gt('fin', inicio);
    if (profesionalId) q = q.eq('profesional_id', profesionalId);
    return q.order('inicio').order('id').range(a, z);
  });
}

/** Cuando el tope salta, lo dice el servidor con el numero real de este salon. */
export function mensajeDeFicha(error: unknown, alternativa: string): string {
  const e = error as { message?: string; hint?: string } | null;
  if (e?.message === 'limite_profesionales') {
    const tope = /(\d+)/.exec(e.hint ?? '')?.[1];
    return `${tope ? local`Este salón tiene el límite en ${tope} profesionales activos.` : local('Este salón ha llegado a su límite de profesionales activos.')} Desactiva a alguien que ya no trabaje contigo para hacer sitio, su historial no se pierde, o escríbenos si necesitas más.`;
  }
  return mensajeDeError(error, alternativa);
}

/** La ficha de quien mira. En un salon de correo unico la cuenta es la del jefe y la ficha la dice la identidad. */
export function fichaPropia(personas: Persona[], perfil: UserProfile | null): Persona | null {
  if (!perfil) return null;
  const identidad = (perfil as UserProfile & { identidad_profesional_id?: string | null }).identidad_profesional_id;
  return personas.find((p) => (identidad ? p.id === identidad : p.profile_id === perfil.id)) ?? null;
}

export function useEquipo() {
  const [datos, setDatos] = useState<DatosEquipo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const vivo = useRef(true);

  const cargar = useCallback(async () => {
    try {
      const perfil = await getUserProfile();
      const esProfesional = perfil ? roleOf(perfil) === 'profesional' : false;
      const negocioId = perfil?.negocio_id ?? NEGOCIO_ID_FALLBACK;
      const salonNombre = perfil?.nombre_negocio || negocioId;
      const gestiona = !!perfil && can(perfil, 'equipo.gestionar');
      if (perfil && !can(perfil, 'equipo.ver') && !esProfesional) {
        if (vivo.current) setDatos({ ...VACIO, perfil, denegado: true, negocioId, salonNombre, gestiona, esProfesional });
        return;
      }

      const hoy = aFecha(new Date());
      const [resProfs, resHor, resSalon, resCierres, bloqueos, citasHoy, resCfg, cuentas] = await Promise.all([
        supabase.from('profesionales').select(COLUMNAS_FICHA).eq('negocio_id', negocioId),
        // horarios_profesional no lleva negocio_id: se acota por su ficha.
        supabase.from('horarios_profesional').select('id, profesional_id, dia_semana, hora_inicio, hora_fin, turno, profesionales!inner(negocio_id)')
          .eq('profesionales.negocio_id', negocioId),
        supabase.from('negocio_horarios').select('dia_semana, abierto, apertura, cierre, pausa_inicio, pausa_fin').eq('negocio_id', negocioId),
        supabase.from('cierres_negocio').select('fecha, motivo').eq('negocio_id', negocioId),
        // Hacia delante, para poder decir "vacaciones hasta el 12" aunque se guarde un dia por fila.
        leerBloqueos(negocioId, sumarDias(hoy, -1), sumarDias(hoy, 130)),
        traerTodo<{ profesional_id: string | null; estado: string }>((a, z) => supabase.from('citas').select('profesional_id, estado')
          .eq('negocio_id', negocioId).gte('inicio', deFecha(hoy).toISOString()).lt('inicio', deFecha(sumarDias(hoy, 1)).toISOString())
          .order('id').range(a, z)),
        supabase.from('negocio_config').select('config').eq('negocio_id', negocioId).maybeSingle(),
        gestiona ? cargarCuentasEquipo() : Promise.resolve({ cuentas: [] as CuentaEquipo[], error: null }),
      ]);
      if (resProfs.error) throw resProfs.error;
      for (const r of [resHor, resSalon, resCierres, resCfg]) {
        if (r.error) reportarError(r.error, { origen: 'app', tipo: 'operativo' });
      }

      const todas = ((resProfs.data ?? []) as Persona[]).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
      const propia = esProfesional ? fichaPropia(todas, perfil) : null;
      const porFicha: Record<string, CuentaEquipo> = {};
      for (const c of cuentas.cuentas) {
        if (!c.profesional_id) continue;
        // En la demo las cuentas son atrezzo y nunca han entrado: avisar de invitaciones seria ruido falso.
        porFicha[c.profesional_id] = IS_DEMO_MODE ? { ...c, estado: 'activa' } : c;
      }
      const conteo: Record<string, number> = {};
      for (const c of citasHoy) {
        if (c.profesional_id && esActiva(c)) conteo[c.profesional_id] = (conteo[c.profesional_id] ?? 0) + 1;
      }

      if (!vivo.current) return;
      setError(null);
      setDatos({
        perfil, denegado: false, negocioId, salonNombre, gestiona, esProfesional,
        personas: esProfesional ? (propia ? [propia] : []) : todas,
        horarios: (resHor.data ?? []) as unknown as FilaHorario[],
        salon: (resSalon.data ?? []) as FilaSalon[],
        cierres: (resCierres.data ?? []) as FilaCierre[],
        bloqueos,
        citasHoy: conteo,
        cuentas: porFicha,
        config: ((resCfg.data as { config?: Record<string, unknown> } | null)?.config ?? {}),
      });
    } catch (e) {
      if (vivo.current) setError(mensajeDeError(e, 'No se pudo cargar el equipo. Inténtalo de nuevo.'));
    }
  }, []);

  useEffect(() => {
    vivo.current = true;
    cargar();
    return () => { vivo.current = false; };
  }, [cargar]);

  return { datos, error, recargar: cargar };
}
