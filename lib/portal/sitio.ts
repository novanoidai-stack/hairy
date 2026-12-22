// De quien es la pagina y en que direccion se esta viendo: la de todos (www.mechaa.es/app/club/<slug>)
// o la propia del negocio (<slug>.mechaa.es/club). Lo que cambia entre las dos son los enlaces; la
// pagina es la misma.

import { rutaNegocio, type MarcaNegocio, type PaginaNegocio } from '../negocio/enlaces.ts';

const DE_TODOS = /^((www\.)?mechaa\.es|localhost|127\.0\.0\.1|.*\.vercel\.app)$/;

export function direccionPropia(host: string): boolean {
  return !DE_TODOS.test(host);
}

export interface Quien {
  slug: string;
  propio: boolean;
}

/** `delHtml`: el HTML que el build deja hecho para cada web propia dice de quien es. */
export function quienDe(host: string, ruta: string, delHtml?: string | null): Quien {
  const propio = direccionPropia(host);
  const trozos = ruta.split('/').filter(Boolean);
  if (trozos[0] === 'app') return { slug: trozos[2] ?? '', propio };
  return { slug: delHtml || host.split('.')[0], propio };
}

export function quien(): Quien {
  const q = quienDe(window.location.hostname, window.location.pathname, document.documentElement.dataset.negocio);
  try {
    return { ...q, slug: decodeURIComponent(q.slug) };
  } catch {
    return q;
  }
}

/** El enlace para reservar desde otra pagina del mismo negocio, sin sacar a nadie de su direccion. */
export function rutaReserva(slug: string): string {
  return rutaNegocio({ slug }, 'reservar', direccionPropia(window.location.hostname));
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
