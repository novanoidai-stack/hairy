// De lo que ya hay en el salon a un borrador. Una cuenta nueva sale casi vacia; un salon
// a medias ve lo que ya tiene y no lo duplica.

import { borradorVacio, elegirBorrador, leerLocal } from './borrador';
import { haContestadoAlgo } from './decidir';
import { desdeNegocioHorarios } from './horario';
import { conTramos } from './reposo';
import { servicioNuevo } from './lectura';
import { tipoProbable } from './plantillas';
import { telefonoEnFormato } from './salon';
import type { Cliente, HechosCompletos } from './hechos';
import type { Borrador, PasoId } from './tipos';

export interface PerfilParaInicio {
  id: string;
  nombre?: string | null;
  nombre_negocio?: string | null;
  phone?: string | null;
  codigo_postal?: string | null;
}

// Sin nombre, el alta guarda el principio del correo. «Hola, ana.garcia92.» es peor que un
// «Hola.» a secas, asi que eso no cuenta como nombre.
export function nombreDePila(n?: string | null, correo?: string | null): string {
  const limpio = (n ?? '').trim();
  if (!limpio || limpio === (correo ?? '').split('@')[0] || /[\d@._]/.test(limpio)) return '';
  const pila = limpio.split(/\s+/)[0];
  return pila.charAt(0).toUpperCase() + pila.slice(1);
}

export async function borradorDelSalon(c: Cliente, negocioId: string, p: PerfilParaInicio, h: HechosCompletos): Promise<Borrador> {
  const base = borradorVacio();
  const [serv, prof, hor] = await Promise.all([
    c.from('servicios').select('id, nombre, precio, duracion_activa_min, duracion_espera_min, duracion_activa_extra_min, categoria, activo').eq('negocio_id', negocioId),
    c.from('profesionales').select('id, nombre, profile_id, activo').eq('negocio_id', negocioId),
    c.from('negocio_horarios').select('dia_semana, abierto, apertura, cierre, pausa_inicio, pausa_fin').eq('negocio_id', negocioId),
  ]);

  const cfg = h.config;
  const texto = (k: string) => (typeof cfg[k] === 'string' ? (cfg[k] as string) : '');
  const nombre = texto('nombre') || (p.nombre_negocio ?? '').trim();
  const servicios = (serv.data ?? []).filter((s) => s.activo !== false).map((s) => {
    const espera = s.duracion_espera_min ?? 0;
    const extra = s.duracion_activa_extra_min ?? 0;
    const fila = servicioNuevo({
      nombre: s.nombre,
      minutos: s.duracion_activa_min + espera + extra,
      precio: Number(s.precio) > 0 ? Number(s.precio) : null,
      categoria: s.categoria || 'General',
      dbId: s.id,
    });
    return espera > 0 ? conTramos(fila, { antes: s.duracion_activa_min, reposo: espera, despues: extra }, 'manual') : fila;
  });
  const personas = (prof.data ?? []).filter((x) => x.activo !== false).map((x) => ({
    id: `per-${x.id}`, nombre: x.nombre, esTitular: x.profile_id === p.id, dbId: x.id,
  }));

  return {
    ...base,
    salon: {
      ...base.salon,
      nombre,
      direccion: texto('direccion'),
      telefono: texto('telefono') || telefonoEnFormato(p.phone ?? ''),
      codigoPostal: p.codigo_postal ?? '',
      tipo: tipoProbable(nombre),
    },
    personas,
    equipoModo: personas.length > 1 ? 'varios' : personas.length === 1 ? 'solo' : null,
    servicios,
    origenServicios: servicios.length ? 'existente' : null,
    horario: desdeNegocioHorarios(hor.data ?? []) ?? base.horario,
    clientasGuardadas: h.clientas,
  };
}

export function elegirInicial(
  negocioId: string,
  desdeSalon: Borrador,
  remoto: Borrador | null,
  almacen: Storage | null,
  soloPaso: PasoId | null,
): { borrador: Borrador; vuelve: boolean } {
  // Un paso suelto desde la lista parte siempre de lo que hay guardado de verdad.
  if (soloPaso) return { borrador: { ...desdeSalon, paso: soloPaso }, vuelve: false };
  const guardado = elegirBorrador(leerLocal(negocioId, almacen), remoto);
  if (!guardado) return { borrador: desdeSalon, vuelve: false };
  return { borrador: guardado, vuelve: haContestadoAlgo(guardado) };
}
