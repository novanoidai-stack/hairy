// La portada de la web propia de un negocio. Todo sale de web_negocio() (migracion web_propia): lo que
// el negocio no ha puesto llega vacio, y la pagina no lo ensena.

import type { MarcaNegocio } from '@/lib/negocio/enlaces';
import { leer } from './red';

export interface ServicioWeb {
  id: string;
  nombre: string;
  descripcion: string | null;
  // Null: el negocio ha elegido no ensenar precios.
  precio: number | null;
  duracion: number;
  categoria: string | null;
  foto: string | null;
  reservable: boolean;
}

export interface DiaHorario {
  // 0 = lunes, como negocio_horarios.
  dia: number;
  abierto: boolean;
  apertura: string | null;
  cierre: string | null;
  pausa_inicio: string | null;
  pausa_fin: string | null;
}

export interface WebNegocio extends MarcaNegocio {
  descripcion: string | null;
  ciudad: string | null;
  provincia: string | null;
  codigo_postal: string | null;
  lat: number | null;
  lng: number | null;
  web: string | null;
  redes: Partial<Record<'instagram' | 'tiktok' | 'youtube' | 'twitch' | 'facebook', string>> | null;
  fondo: string | null;
  compartir: string | null;
  buscadores: boolean;
  zona: string;
  fotos: { url: string; alt: string | null }[];
  servicios: ServicioWeb[];
  equipo: { id: string; nombre: string; foto: string | null }[];
  horario: DiaHorario[];
  // Dias sueltos en que no abre, de aqui a un mes ('AAAA-MM-DD').
  cierres: string[];
  valoracion: number | null;
  resenas_total: number;
  resenas: { puntuacion: number; comentario: string; autor: string | null; fecha: string }[];
}

export function getWeb(slug: string): Promise<WebNegocio | null> {
  return leer<WebNegocio | null>('web_negocio', { p_slug: slug });
}
