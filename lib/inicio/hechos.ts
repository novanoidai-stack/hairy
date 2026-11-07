// Lo que hay de verdad en el salon, leido de sus tablas. De aqui salen el estado de
// puesta en marcha, si alguien tiene que ver Inicio y la lista de lo que falta: nada se
// marca a mano, asi que un paso se reabre solo si, por ejemplo, se borra el ultimo servicio.

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';
import type { HechosSalon } from './falta';
import { sanearBorrador } from './borrador';
import type { Borrador } from './tipos';
import type { EstadoInicio } from './decidir';

export type Cliente = SupabaseClient<Database>;

export interface ConfigInicio {
  estado: EstadoInicio | null;
  paso: string | null;
  borrador: Borrador | null;
  enlaceCompartido: boolean;
  listaCerrada: boolean;
}

export function leerConfigInicio(config: Record<string, unknown> | null | undefined): ConfigInicio {
  const i = (config?.inicio ?? {}) as Record<string, unknown>;
  const estado = i.estado === 'en_curso' || i.estado === 'terminado' ? i.estado : null;
  return {
    estado,
    paso: typeof i.paso === 'string' ? i.paso : null,
    borrador: sanearBorrador(i.borrador),
    enlaceCompartido: i.enlaceCompartido === true,
    listaCerrada: i.listaCerrada === true,
  };
}

export interface HechosCompletos extends HechosSalon {
  config: Record<string, unknown>;
  inicio: ConfigInicio;
  bienvenidaVista: boolean;
  conFoto: boolean;
  recordatorios: boolean;
}

// Una fila por tabla y en paralelo. Las de configuracion las comparte fetchSinRepetir
// con quien las pida a la vez, asi que esto no suma peticiones al arrancar la agenda.
export async function leerHechos(c: Cliente, negocioId: string, usuarioId: string): Promise<HechosCompletos> {
  const [serv, prof, hor, cfg, portal, citas, clientes, fiscal, acceso] = await Promise.all([
    c.from('servicios').select('id, activo, precio, duracion_activa_min, foto_url').eq('negocio_id', negocioId),
    c.from('profesionales').select('id, activo, profile_id').eq('negocio_id', negocioId),
    c.from('negocio_horarios').select('abierto, apertura, cierre').eq('negocio_id', negocioId),
    c.from('negocio_config').select('config').eq('negocio_id', negocioId).maybeSingle(),
    c.from('negocio_portal').select('slug, portal_activo').eq('negocio_id', negocioId).maybeSingle(),
    c.from('citas').select('id', { count: 'exact', head: true }).eq('negocio_id', negocioId).neq('estado', 'cancelada'),
    c.from('clientes').select('id', { count: 'exact', head: true }).eq('negocio_id', negocioId),
    c.from('config_fiscal').select('nif, razon_social').eq('negocio_id', negocioId).maybeSingle(),
    c.rpc('acceso_salon_estado'),
  ]);

  // Con las tablas principales rotas no se sabe nada: mejor reconocerlo que contestar
  // «salon vacio» y sacar la puesta en marcha a quien lleva anos trabajando.
  const fallo = serv.error ?? prof.error ?? cfg.error;
  if (fallo) throw fallo;

  const servicios = (serv.data ?? []).filter((s) => s.activo !== false);
  const personas = (prof.data ?? []).filter((p) => p.activo !== false);
  const ids = personas.map((p) => p.id);

  let conHorario = new Set<string>();
  if (ids.length > 0) {
    const { data } = await c.from('horarios_profesional').select('profesional_id').in('profesional_id', ids);
    conHorario = new Set((data ?? []).map((h) => h.profesional_id));
  }

  const config = ((cfg.data?.config ?? {}) as Record<string, unknown>);
  const inicio = leerConfigInicio(config);
  const texto = (k: string) => typeof config[k] === 'string' && (config[k] as string).trim() !== '';

  return {
    servicios: servicios.filter((s) => Number(s.precio) > 0 && Number(s.duracion_activa_min) > 0).length,
    personas: personas.length,
    personasSinHorario: ids.filter((id) => !conHorario.has(id)).length,
    horarioSalon: (hor.data ?? []).some((h) => h.abierto && h.apertura && h.cierre),
    nombre: texto('nombre'),
    direccion: texto('direccion'),
    telefono: texto('telefono'),
    enlaceActivo: !!(portal.data?.slug && portal.data?.portal_activo),
    slug: portal.data?.slug ?? null,
    citas: citas.count ?? 0,
    clientas: clientes.count ?? 0,
    conAcceso: personas.filter((p) => p.profile_id && p.profile_id !== usuarioId).length,
    modoCompartido: (acceso.data as { modo?: string } | null)?.modo === 'compartido',
    fiscal: !!(fiscal.data?.nif && fiscal.data?.razon_social),
    enlaceCompartido: inicio.enlaceCompartido,
    config,
    inicio,
    bienvenidaVista: config.bienvenidaVista === true,
    conFoto: servicios.some((s) => !!s.foto_url),
    // Ausente = activo: es el defecto de Ajustes y del motor de envio.
    recordatorios: config.notifRecordatorioActiva !== false,
  };
}
