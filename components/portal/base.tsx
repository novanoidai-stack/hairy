// Lo comun a todas las paginas publicas: idioma, zona, la marca del salon y el arranque.
//
// Estas paginas NO son la app: tienen su propio bundle (scripts/build-portal.mjs), sin React Native
// ni supabase-js. Se escriben en React normal; al compilar, `react` se sustituye por preact/compat,
// que pesa 40 veces menos. Para el compilador de tipos y para quien las lee son React y punto.

import { createContext, useContext, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { localeOf, makeT, normLang, type TFn } from '@/lib/portalI18n';
import { coloresDeAcento } from '@/lib/portal/acento';
import { ZONA_POR_DEFECTO } from '@/lib/portal/tiempo';
import { estaEmbebido, vigilarErrores } from '@/lib/portal/reportar';
import { paramDeEnlaceWhatsapp } from '@/lib/enlacesWhatsapp';

export interface Ajustes {
  t: TFn;
  loc: string;
  zona: string;
}

export function ajustes(idioma?: string | null, zona?: string | null): Ajustes {
  return { t: makeT(idioma), loc: localeOf(idioma), zona: zona || ZONA_POR_DEFECTO };
}

export const Contexto = createContext<Ajustes>(ajustes());

export function useAjustes(): Ajustes {
  return useContext(Contexto);
}

export interface Marca {
  nombre?: string | null;
  logo?: string | null;
  color?: string | null;
  idioma?: string | null;
}

// El salon se adueña de la pagina: su color, su nombre en la pestaña y su logo como icono.
export function aplicarMarca(m: Marca): void {
  const { acento, sobreAcento, acentoTexto } = coloresDeAcento(m.color);
  const raiz = document.documentElement;
  raiz.style.setProperty('--acento', acento);
  raiz.style.setProperty('--sobre-acento', sobreAcento);
  raiz.style.setProperty('--acento-texto', acentoTexto);
  raiz.lang = normLang(m.idioma);
  if (m.nombre) document.title = m.nombre;
  if (m.logo) document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.setAttribute('href', m.logo.replace(/^https:\/\/(www\.)?mechaa\.es(?=\/)/, ''));
}

// Segmento de la ruta: /app/r/<slug>, /app/cita/<id>... Los enlaces viejos de WhatsApp traen un
// `{{1}}` pegado delante de la variable, y siguen en los moviles de las clientas.
export function parametroDeRuta(): string {
  const trozos = window.location.pathname.split('/').filter(Boolean);
  try {
    return paramDeEnlaceWhatsapp(decodeURIComponent(trozos[2] ?? ''));
  } catch {
    return paramDeEnlaceWhatsapp(trozos[2] ?? '');
  }
}

// Las metricas de Vercel no usan cookies y solo existen en produccion: en local darian un 404.
function metricasVercel(): void {
  if (!/(^|\.)mechaa\.es$/.test(window.location.hostname) || estaEmbebido()) return;
  for (const src of ['/_vercel/insights/script.js', '/_vercel/speed-insights/script.js']) {
    const s = document.createElement('script');
    s.src = src;
    s.defer = true;
    document.head.appendChild(s);
  }
}

export function arrancar(Pagina: () => ReactElement): void {
  vigilarErrores();
  const raiz = document.getElementById('portal');
  if (!raiz) return;
  raiz.textContent = '';
  raiz.removeAttribute('aria-busy');
  createRoot(raiz).render(<Pagina />);
  metricasVercel();
}
