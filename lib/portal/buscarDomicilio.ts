// Lo que la pagina de barberos a domicilio pide a la base de datos. Siempre con el slug: en la web de un
// negocio solo salen los suyos.

import type { MarcaNegocio } from '@/lib/negocio/enlaces';
import { ErrorPortal, escribir, leer } from './red';
import type { Barbero, CondicionesRed, DatosDomicilio } from './redDomicilio';
import { datosDelHtml, esEjemplo } from './sitio';

export async function getDomicilio(slug: string): Promise<DatosDomicilio | null> {
  if (esEjemplo()) (await import('./ejemplo')).avisar('Es un ejemplo: estas personas no existen.');
  const r = await leer<{ error?: string; marca?: MarcaNegocio; redes?: CondicionesRed[]; codigos?: string[] }>('red_buscar', { p_cp: null, p_slug: slug });
  if (r.error) {
    // Demasiadas busquedas desde la misma conexion (la comparte medio barrio en datos moviles): la
    // pagina existe igual. Si el HTML trae de quien es, se ensena sin lo que falta.
    const marca = datosDelHtml<MarcaNegocio>(slug);
    if (!marca) throw new ErrorPortal(r.error);
    return { ...marca, red: null, codigos: [] };
  }
  return r.marca ? { ...r.marca, red: r.redes?.[0] ?? null, codigos: r.codigos ?? [] } : null;
}

export async function buscarBarberos(slug: string, cp: string): Promise<{ error: 'cp' | 'limite' } | { error?: undefined; barberos: Barbero[] }> {
  if (esEjemplo()) return (await import('./ejemplo')).barberosDeEjemplo(slug);
  return leer('red_buscar', { p_cp: cp, p_slug: slug });
}

export type MotivoAviso = 'permiso' | 'cp' | 'telefono' | 'cerrada' | 'limite';

// Repetirlo no apunta dos veces: es un movil por codigo postal.
export function avisame(slug: string, cp: string, telefono: string): Promise<{ ok?: true; error?: MotivoAviso }> {
  return escribir('red_avisame', { p_cp: cp, p_telefono: telefono, p_acepta: true, p_slug: slug });
}
