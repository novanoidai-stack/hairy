// Que ensena la portada de un negocio y en que orden. Puro: lo pinta tambien el build, en Node.
import type { WebNegocio } from './web';

export interface Foto {
  url: string;
  alt: string | null;
}

/** Los servicios por categorias, en el orden en que llegan. Los que no tienen, al final y juntos. */
export function agruparServicios<T extends { categoria: string | null }>(servicios: T[]): { categoria: string | null; servicios: T[] }[] {
  const grupos = new Map<string, T[]>();
  for (const s of servicios) {
    const categoria = s.categoria?.trim() ?? '';
    grupos.set(categoria, [...(grupos.get(categoria) ?? []), s]);
  }
  const sueltos = grupos.get('');
  grupos.delete('');
  return [
    ...[...grupos].map(([categoria, suyos]) => ({ categoria, servicios: suyos })),
    ...(sueltos ? [{ categoria: null, servicios: sueltos }] : []),
  ];
}

/** La primera foto abre la pagina; si no ha subido ninguna, vale la de la reserva. Ninguna sale dos veces. */
export function fotosDePortada(w: Pick<WebNegocio, 'fotos' | 'fondo'>): { principal: Foto | null; resto: Foto[] } {
  const fotos = w.fotos.filter((f, i) => f.url && w.fotos.findIndex((x) => x.url === f.url) === i);
  return { principal: fotos[0] ?? (w.fondo ? { url: w.fondo, alt: null } : null), resto: fotos.slice(1, 6) };
}

/** Lo ultimo de la tienda que se puede comprar y tiene foto. Llega ordenado de lo mas nuevo a lo mas viejo. */
export function ultimasCosas<T extends { quedan: number; imagen: string | null }>(productos: T[], cuantas = 4): T[] {
  return productos.filter((p) => p.quedan > 0 && p.imagen).slice(0, cuantas);
}

/** Lo que se puede decir de un euro en el club: en una visita y en un producto puede dar distinto. Null: no da nada. */
export function fraseFichas(visita: number, producto: number): 'club_texto' | 'club_dos' | 'club_visita' | 'club_producto' | null {
  if (visita === producto) return visita > 0 ? 'club_texto' : null;
  if (!producto) return 'club_visita';
  return visita ? 'club_dos' : 'club_producto';
}

/** Los premios del club de menos a mas. Si son muchos, el primero, el ultimo y los de en medio repartidos. */
export function escalera<T extends { fichas: number }>(premios: T[], cuantos = 5): T[] {
  const orden = [...premios].sort((a, b) => a.fichas - b.fichas);
  if (orden.length <= cuantos) return orden;
  return Array.from({ length: cuantos }, (_, i) => orden[Math.round((i * (orden.length - 1)) / (cuantos - 1))]);
}

/** Las redes que ha puesto, con su nombre. Solo direcciones de internet: el dato lo escribe una persona. */
export function redesDe(redes: WebNegocio['redes']): { nombre: string; url: string }[] {
  const nombres = { instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', twitch: 'Twitch', facebook: 'Facebook' } as const;
  return (Object.keys(nombres) as (keyof typeof nombres)[])
    .map((k) => ({ nombre: nombres[k], url: redes?.[k] ?? '' }))
    .filter((r) => /^https?:\/\//i.test(r.url));
}
