// De quien es la pagina y en que direccion se esta viendo: la de todos (www.mechaa.es/app/club/<slug>)
// o la propia del negocio (<slug>.mechaa.es/club). Lo que cambia entre las dos son los enlaces; la
// pagina es la misma.

import { rutaNegocio, type MarcaNegocio, type PaginaNegocio } from '../negocio/enlaces.ts';

const DE_TODOS = /^((www\.)?mechaa\.es|localhost|127\.0\.0\.1|.*\.vercel\.app)$/;

export function direccionPropia(host: string): boolean {
  return !DE_TODOS.test(host);
}

/**
 * Si esa direccion es la de ese negocio. En la de una barberia se abren tambien paginas de otros: la reserva y la
 * cita con sus barberos a domicilio, que tienen cada uno su negocio. `delHtml`: el HTML que el build deja hecho
 * para cada web propia dice de quien es.
 */
function esSuDireccion(host: string, slug: string, delHtml?: string | null): boolean {
  return direccionPropia(host) && slug === (delHtml || host.split('.')[0]);
}

export interface Quien {
  slug: string;
  // La direccion es la suya: sus enlaces pueden ser los cortos.
  propio: boolean;
}

export function quienDe(host: string, ruta: string, delHtml?: string | null): Quien {
  const trozos = ruta.split('/').filter(Boolean);
  const slug = trozos[0] === 'app' ? trozos[2] ?? '' : delHtml || host.split('.')[0];
  return { slug, propio: esSuDireccion(host, slug, delHtml) };
}

export function quien(): Quien {
  const q = quienDe(window.location.hostname, window.location.pathname, document.documentElement.dataset.negocio);
  try {
    return { ...q, slug: decodeURIComponent(q.slug) };
  } catch {
    return q;
  }
}

/** El enlace para reservar con ese negocio desde otra pagina, sin sacar a nadie de la direccion en la que esta. */
export function rutaReserva(slug: string): string {
  return rutaNegocio({ slug }, 'reservar', esSuDireccion(window.location.hostname, slug, document.documentElement.dataset.negocio));
}

/** Lo que el build dejo escrito en la pagina, para pintar sin esperar a la red. */
export function datosDelHtml<T extends MarcaNegocio>(slug: string): T | null {
  try {
    const datos = JSON.parse(document.getElementById('datos')?.textContent || 'null') as T | null;
    return datos?.slug === slug ? datos : null;
  } catch {
    return null;
  }
}

/** `?ejemplo=1`: se ensena algo inventado, y la pagina lo dice. Lo entienden la tienda y la de barberos a domicilio. */
export const esEjemplo = (): boolean => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('ejemplo') === '1';

const CON_RUTA_CORTA: Record<string, PaginaNegocio> = { r: 'reservar', inicio: 'inicio', club: 'club', tienda: 'tienda', domicilio: 'domicilio' };
const CON_LA_MISMA = new Set(['cita', 'presupuesto', 'contacto', 'resena']);

/**
 * Los enlaces de siempre (los de WhatsApp, los guardados en un movil) van a www.mechaa.es. Si el negocio
 * tiene su direccion, la pagina se abre en ella: aqui sale cual es, o null si no hay que moverse. Las de
 * pagar no se mueven nunca, que hay un cobro a medias.
 */
export function enSuDireccion(host: string, ruta: string, resto: string, m?: Partial<Pick<MarcaNegocio, 'slug' | 'dominio'>> & { paginas?: MarcaNegocio['paginas'] | null } | null): string | null {
  if (!/^(www\.)?mechaa\.es$/.test(host) || !m?.dominio || !/^[a-z0-9-]+\.mechaa\.es$/.test(m.dominio) || m.dominio === 'www.mechaa.es') return null;
  const [app, pagina, id] = ruta.split('/').filter(Boolean);
  if (app !== 'app' || !id) return null;
  if (pagina in CON_RUTA_CORTA) return `https://${m.dominio}${rutaNegocio({ slug: m.slug ?? '', paginas: m.paginas }, CON_RUTA_CORTA[pagina], true)}${resto}`;
  return CON_LA_MISMA.has(pagina) ? `https://${m.dominio}${ruta}${resto}` : null;
}
