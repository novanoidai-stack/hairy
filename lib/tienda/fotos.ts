// Las fotos de los productos: a que tamano se suben y donde viven. Lo que toca el navegador (abrir la
// foto y volver a dibujarla) esta en prepararFoto.web.ts.

export const LADO_MAXIMO = 1200;
export const CALIDAD = 0.82;
export const BUCKET = 'salon-fotos';

/** Las medidas a las que se dibuja: el lado mayor a 1200 y nunca mas grande que la original. */
export function medidasReducidas(ancho: number, alto: number, lado = LADO_MAXIMO): { ancho: number; alto: number } {
  const mayor = Math.max(ancho, alto);
  if (!(mayor > 0)) return { ancho: 0, alto: 0 };
  const escala = Math.min(1, lado / mayor);
  return { ancho: Math.max(1, Math.round(ancho * escala)), alto: Math.max(1, Math.round(alto * escala)) };
}

/** La primera carpeta es el negocio: es lo que miran los permisos del bucket. */
export const carpetaDeFotos = (negocioId: string) => `${negocioId}/productos/`;
export const rutaDeFoto = (negocioId: string, id: string) => `${carpetaDeFotos(negocioId)}${id}.jpg`;

/**
 * La ruta dentro del bucket si la foto la subimos nosotros a la carpeta de este negocio, o null. Una
 * imagen de fuera (importada, de otra carpeta) se deja de usar, pero no se borra.
 */
export function rutaPropia(url: string | null | undefined, negocioId: string): string | null {
  const trozo = `/storage/v1/object/public/${BUCKET}/`;
  const i = (url ?? '').indexOf(trozo);
  if (i < 0) return null;
  let ruta = '';
  try { ruta = decodeURIComponent(url!.slice(i + trozo.length).split(/[?#]/)[0]); } catch { return null; }
  return ruta.startsWith(carpetaDeFotos(negocioId)) && !ruta.includes('..') ? ruta : null;
}
