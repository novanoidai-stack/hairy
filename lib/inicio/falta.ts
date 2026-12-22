// La lista corta de despues: lo que aun no esta hecho, sacado de los datos reales y no
// de lo que alguien marco. Un paso hecho desaparece solo y se reabre si se deshace.

import { voz } from '../negocio/voz';
import { local } from '../negocio/local';

export interface HechosSalon {
  servicios: number;
  personas: number;
  personasSinHorario: number;
  horarioSalon: boolean;
  nombre: boolean;
  direccion: boolean;
  telefono: boolean;
  enlaceActivo: boolean;
  slug: string | null;
  citas: number;
  clientas: number;
  // Personas del equipo con cuenta propia, sin contar a quien da de alta el salon.
  conAcceso: number;
  modoCompartido: boolean;
  fiscal: boolean;
  enlaceCompartido: boolean;
}

export type FaltaId =
  | 'servicios' | 'equipo' | 'horario' | 'direccion' | 'cita' | 'enlace' | 'clientas' | 'accesos' | 'fiscal';

export type DestinoFalta =
  | { tipo: 'paso'; paso: 'salon' | 'equipo' | 'servicios' | 'horario' | 'clientas' }
  | { tipo: 'ruta'; pathname: string; params?: Record<string, string> }
  | { tipo: 'nueva_cita' }
  | { tipo: 'compartir' };

export interface ItemFalta {
  id: FaltaId;
  titulo: string;
  destino: DestinoFalta;
}

export function calcularFalta(h: HechosSalon): ItemFalta[] {
  const out: ItemFalta[] = [];
  const add = (cond: boolean, id: FaltaId, titulo: string, destino: DestinoFalta) => {
    if (cond) out.push({ id, titulo, destino });
  };

  // Primero lo que impide trabajar. Sin esto, el resto de la lista no significa nada.
  add(h.servicios === 0, 'servicios', 'Añade tus servicios', { tipo: 'paso', paso: 'servicios' });
  add(h.personas === 0, 'equipo', local('Di quién trabaja en el salón'), { tipo: 'paso', paso: 'equipo' });
  add(!h.horarioSalon || h.personasSinHorario > 0, 'horario', 'Marca cuándo abres', { tipo: 'paso', paso: 'horario' });

  const puedeReservar = h.servicios > 0 && h.personas > 0 && h.horarioSalon;
  add(puedeReservar && h.citas === 0, 'cita', 'Apunta tu primera cita', { tipo: 'nueva_cita' });
  add(puedeReservar && h.enlaceActivo && !h.enlaceCompartido && h.citas === 0, 'enlace', 'Comparte tu enlace de reservas', { tipo: 'compartir' });
  add(h.clientas === 0, 'clientas', voz('Trae a tus clientas', 'Trae a tus clientes'), { tipo: 'paso', paso: 'clientas' });
  add(!h.direccion || !h.telefono, 'direccion', 'Completa la dirección y el teléfono', { tipo: 'paso', paso: 'salon' });
  add(h.personas > 1 && h.conAcceso === 0 && !h.modoCompartido, 'accesos', 'Da acceso a tu equipo', { tipo: 'ruta', pathname: '/(tabs)/equipo' });
  add(!h.fiscal, 'fiscal', 'Rellena tus datos de facturación', { tipo: 'ruta', pathname: '/(tabs)/configuracion', params: { tab: 'pagos' } });
  return out;
}

export function nucleoListo(h: Pick<HechosSalon, 'servicios' | 'personas' | 'personasSinHorario' | 'horarioSalon' | 'nombre' | 'direccion' | 'telefono'>): boolean {
  return h.servicios > 0 && h.personas > 0 && h.personasSinHorario === 0 && h.horarioSalon && h.nombre && h.direccion && h.telefono;
}
