// Lo comun a todas las paginas publicas: idioma, zona, la marca del salon y el arranque.
//
// Estas paginas NO son la app: tienen su propio bundle (scripts/build-portal.mjs), sin React Native
// ni supabase-js. Se escriben en React normal; al compilar, `react` se sustituye por preact/compat,
// que pesa 40 veces menos. Para el compilador de tipos y para quien las lee son React y punto.

import { createContext, useContext, useEffect, useState, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { hayIdioma, localeOf, makeT, normLang, traerIdioma, type TFn } from '@/lib/portalI18n';
import { coloresDeAcento } from '@/lib/portal/acento';
import { ZONA_POR_DEFECTO } from '@/lib/portal/tiempo';
import { estaEmbebido, vigilarErrores } from '@/lib/portal/reportar';
import { paramDeEnlaceWhatsapp } from '@/lib/enlacesWhatsapp';
import { enSuDireccion } from '@/lib/portal/sitio';
import type { MarcaNegocio } from '@/lib/negocio/enlaces';

export interface Ajustes {
  t: TFn;
  loc: string;
  zona: string;
}

export function ajustes(idioma?: string | null, zona?: string | null, tipo?: string | null): Ajustes {
  return { t: makeT(idioma, tipo), loc: localeOf(idioma), zona: zona || ZONA_POR_DEFECTO };
}

export const Contexto = createContext<Ajustes>(ajustes());

export function useAjustes(): Ajustes {
  return useContext(Contexto);
}

/** Si ya estan los textos de ese idioma. El ingles se baja aparte: mientras llega no se pinta, o saldria a medias. */
export function useIdioma(idioma?: string | null): boolean {
  const [, repintar] = useState(0);
  useEffect(() => {
    if (!hayIdioma(idioma)) void traerIdioma(idioma).then(() => repintar((n) => n + 1));
  }, [idioma]);
  return hayIdioma(idioma);
}

export interface Marca {
  nombre?: string | null;
  logo?: string | null;
  color?: string | null;
  idioma?: string | null;
  // Lo que anade su web propia: tema, icono y direccion. Sin ella, la pagina va en claro.
  marca?: Partial<MarcaNegocio> | null;
}

/** La direccion propia del negocio, con lo que lleve la barra, si esta pagina se ha abierto por la de todos. */
export function aSuDireccion(marca: Marca['marca']): string | null {
  const { hostname, pathname, search, hash } = window.location;
  return estaEmbebido() ? null : enSuDireccion(hostname, pathname, search + hash, marca);
}

// El salon se adueña de la pagina: su color, su nombre en la pestaña y su logo como icono.
export function aplicarMarca(m: Marca): void {
  const suya = aSuDireccion(m.marca);
  if (suya) window.location.replace(suya);
  const oscuro = m.marca?.tema === 'oscuro';
  const { acento, sobreAcento, acentoTexto } = coloresDeAcento(m.color, oscuro);
  const raiz = document.documentElement;
  if (oscuro) raiz.dataset.tema = 'oscuro';
  else delete raiz.dataset.tema;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', oscuro ? '#0B0B0C' : '#FFFFFF');
  raiz.style.setProperty('--acento', acento);
  raiz.style.setProperty('--sobre-acento', sobreAcento);
  raiz.style.setProperty('--acento-texto', acentoTexto);
  raiz.lang = normLang(m.idioma);
  // El HTML de una web propia ya trae su titulo, que dice mas que el nombre a secas. Pero es el del dueño de la
  // direccion, y en ella se abren paginas de otros (la cita con uno de sus barberos a domicilio).
  const delHtml = raiz.dataset.negocio;
  if (m.nombre && (!delHtml || delHtml !== m.marca?.slug)) document.title = m.nombre;
  const icono = m.marca?.icono || m.logo;
  if (icono) document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.setAttribute('href', icono.replace(/^https:\/\/(www\.)?mechaa\.es(?=\/)/, ''));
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
