// De quien es la pagina y en que direccion se esta viendo: la de todos (www.mechaa.es/app/club/<slug>)
// o la propia del negocio (<slug>.mechaa.es/club). Lo que cambia entre las dos son los enlaces; la
// pagina es la misma.

import { rutaNegocio, type MarcaNegocio } from '@/lib/negocio/enlaces';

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
