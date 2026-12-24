// Lo que la tienda pide a la base de datos (migracion tienda_apartados). Un `{ error }` es una respuesta,
// no un fallo: dice por que no se ha podido y la pagina le pone su frase.

import { ErrorPortal, escribir, leer } from './red';
import { datosDelHtml, esEjemplo } from './sitio';
import type { Apartado, TiendaPublica } from './tienda';

export type MotivoApartar =
  | 'cerrada' | 'clave' | 'unidades' | 'limite' | 'llave' | 'nombre' | 'telefono' | 'captcha' | 'producto' | 'agotado' | 'tope';

export type RespuestaApartar = (Apartado & { error?: undefined }) | { error: MotivoApartar; quedan?: number; por_persona?: number };

export interface EnvioApartar {
  p_producto_id: string;
  p_unidades: number;
  p_clave: string;
  p_llave: string | null;
  p_nombre: string | null;
  p_telefono: string | null;
}

export async function getTienda(slug: string): Promise<TiendaPublica | null> {
  const suya = await leer<TiendaPublica | null>('tienda_publica', { p_slug: slug });
  if (!esEjemplo()) return suya;
  const ejemplo = await import('./ejemplo');
  ejemplo.avisar('Es un ejemplo: aquí no se aparta nada de verdad.');
  return ejemplo.tiendaDeEjemplo(suya, datosDelHtml(slug));
}

export async function apartar(slug: string, envio: EnvioApartar, captcha?: string): Promise<RespuestaApartar> {
  if (esEjemplo()) return (await import('./ejemplo')).apartarDeEjemplo(envio.p_producto_id, envio.p_unidades);
  const r = await escribir<RespuestaApartar | null>('tienda_apartar', { p_slug: slug, ...envio, p_captcha_token: captcha ?? null });
  // Siempre dice algo: lo apartado o por que no. Con un «nada» no se sabe si se ha hecho, igual que si se corta.
  if (!r) throw new ErrorPortal('red', undefined, true);
  return r;
}

export async function misApartados(ids: string[]): Promise<Apartado[]> {
  if (esEjemplo()) return (await import('./ejemplo')).misApartadosDeEjemplo();
  return leer<Apartado[]>('tienda_mios', { p_ids: ids });
}

export async function soltar(id: string): Promise<Apartado | { error: 'limite' | 'apartado' }> {
  if (esEjemplo()) return (await import('./ejemplo')).soltarDeEjemplo(id);
  return escribir<Apartado | { error: 'limite' | 'apartado' }>('tienda_soltar', { p_id: id });
}
