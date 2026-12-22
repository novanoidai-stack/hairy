// La marca del salon DENTRO del programa: su color en vez del fuego de Mecha y su logo en la
// barra. Lo enciende el salon (config.marcaEnPrograma) y viene apagado: nadie ve cambiar su
// programa sin pedirlo. El color y el logo son los de su portal (negocio_portal), una sola fuente.
//
// El salon puede elegir cualquier color, asi que aqui se garantiza que se lee: el relleno se
// separa del fondo, lo escrito encima pasa AA y el acento usado como texto tambien, en claro y
// en oscuro. Se pisan las variables --m-acento* de app/globals.css; el resto del programa no
// se entera.
import { contraste, sinTono, TINTA_CLARA } from '../portal/acento.ts';

export interface MarcaPrograma {
  color: string | null;
  logo: string | null;
  // Para la pestana del navegador, la carga y la pantalla de entrar.
  nombre?: string | null;
  slug?: string | null;
  icono?: string | null;
  // El de su web. Si es 'oscuro', su logo se lee sobre negro y aqui no necesita placa blanca.
  tema?: string | null;
}

export type Variables = Record<string, string>;

const BLANCO = '#FFFFFF';
const TINTA = '#1D1D1F';
const NEGRO = '#000000';
/** La superficie del tema oscuro: contra ella tiene que leerse el acento como texto. */
const SUPERFICIE_OSCURA = '#1C1C1E';
/** El color con el que nace todo portal. Nadie lo ha elegido: es la marca de Mecha. */
const SIN_ELEGIR = new Set(['', '#f4501e']);

type Rgb = [number, number, number];

function canales(hex: string): Rgb | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) as Rgb;
}

const aHex = (c: Rgb) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
const hacia = (c: Rgb, destino: number, f: number) => c.map((v) => v + (destino - v) * f) as Rgb;
const trio = (hex: string) => (canales(hex) ?? [0, 0, 0]).join(' ');

/** Acerca el color a negro (o a blanco) lo justo para llegar a ese contraste. Conserva el tono. */
function hastaContraste(base: Rgb, contra: string, minimo: number, destino: 0 | 255): string {
  for (let f = 0; f <= 1.0001; f += 0.04) {
    const c = aHex(hacia(base, destino, f));
    if (contraste(c, contra) >= minimo) return c;
  }
  return destino === 0 ? TINTA : BLANCO;
}

const encima = (relleno: string, oscuroPrimero: boolean) => {
  const [a, b] = oscuroPrimero ? [NEGRO, BLANCO] : [BLANCO, TINTA];
  return contraste(relleno, a) >= 4.5 || contraste(relleno, a) >= contraste(relleno, b) ? a : b;
};

/** Las variables que pisan el acento, o null si el salon no ha elegido color (o no es un color). */
export function variablesDeMarca(hex: string | null | undefined): { claro: Variables; oscuro: Variables } | null {
  const valor = (hex ?? '').trim().toLowerCase();
  const base = SIN_ELEGIR.has(valor) ? null : canales(valor);
  if (!base) return null;

  const hondo = hastaContraste(base, BLANCO, 4.5, 0);
  // Hay una franja de colores (ni claros ni oscuros) donde ni el blanco ni la tinta se leen
  // encima: ahi el relleno baja hasta que el blanco pasa AA.
  const tanteo = hastaContraste(base, BLANCO, 3, 0);
  const acento = contraste(tanteo, encima(tanteo, false)) >= 4.5 ? tanteo : hondo;
  const claro: Variables = {
    '--m-acento': acento,
    '--m-acento-rgb': trio(acento),
    '--m-acento-encima': aHex(hacia(canales(acento) as Rgb, 0, 0.1)),
    '--m-acento-hondo': hondo,
    '--m-acento-hondo-rgb': trio(hondo),
    '--m-acento-suave': `rgba(${(canales(acento) as Rgb).join(', ')}, .12)`,
    '--m-sobre-acento': encima(acento, false),
  };

  const luz = sinTono(base) ? TINTA_CLARA : hastaContraste(base, SUPERFICIE_OSCURA, 4.5, 255);
  const oscuro: Variables = {
    '--m-acento': luz,
    '--m-acento-rgb': trio(luz),
    '--m-acento-encima': aHex(hacia(canales(luz) as Rgb, 255, 0.15)),
    '--m-acento-hondo': luz,
    '--m-acento-hondo-rgb': trio(luz),
    '--m-acento-suave': `rgba(${(canales(luz) as Rgb).join(', ')}, .18)`,
    '--m-sobre-acento': encima(luz, true),
  };
  return { claro, oscuro };
}

/** La hoja de estilos que aplica la marca. Doble :root para ganar a globals.css venga donde venga. */
export function cssDeMarca(hex: string | null | undefined): string {
  const v = variablesDeMarca(hex);
  if (!v) return '';
  const bloque = (vars: Variables) => Object.entries(vars).map(([k, val]) => `${k}:${val}`).join(';');
  return `:root:root{${bloque(v.claro)}}@media screen{:root:root[data-tema="oscuro"]{${bloque(v.oscuro)}}}`;
}

/** De lo guardado (config + fila del portal) a la marca, o null si esta apagada o vacia. */
export function marcaDesde(
  config: Record<string, unknown> | null | undefined,
  fila: object | null | undefined,
): MarcaPrograma | null {
  if (config?.marcaEnPrograma !== true) return null;
  // La fila del portal llega con tipos distintos segun quien la lea: aqui solo importan estos campos.
  const portal = (fila ?? {}) as { color_acento?: unknown; logo_url?: unknown; nombre_publico?: unknown; slug?: unknown; icono_url?: unknown; tema?: unknown };
  const color = typeof portal.color_acento === 'string' && variablesDeMarca(portal.color_acento) ? portal.color_acento.trim() : null;
  const imagen = (v: unknown) => (typeof v === 'string' && /^https:\/\//.test(v) ? v : null);
  const texto = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const logo = imagen(portal.logo_url);
  if (!color && !logo) return null;
  return { color, logo, nombre: texto(portal.nombre_publico), slug: texto(portal.slug), icono: imagen(portal.icono_url), tema: texto(portal.tema) };
}

// --- En este navegador -------------------------------------------------------------------
// Como el perfil: arranca sincrono con lo recordado (sin parpadeo naranja al abrir) y la cuenta
// manda al entrar. En la demo se guarda aparte, para no mezclarla con la cuenta de quien mira.

const CLAVE = 'mecha:marca';
const ID_HOJA = 'm-marca';

const g = globalThis as unknown as { window?: any; document?: any };

function clave(): string {
  let embebida = false;
  try { embebida = !!g.window && g.window.top !== g.window.self; } catch { embebida = true; }
  return embebida ? `${CLAVE}:demo` : CLAVE;
}

function recordada(): MarcaPrograma | null {
  try {
    const crudo = g.window?.localStorage?.getItem(clave());
    if (!crudo) return null;
    const o = JSON.parse(crudo) as Record<string, unknown>;
    return marcaDesde({ marcaEnPrograma: true }, { color_acento: o.color, logo_url: o.logo, nombre_publico: o.nombre, slug: o.slug, icono_url: o.icono, tema: o.tema });
  } catch { return null; }
}

let tituloDeSiempre: string | null = null;

// El icono de la pestana, y el icono y el nombre que quedan al guardar el programa en la pantalla de
// inicio del movil o de la tablet. Se guarda lo que traia la pagina (scripts/postbuild-web.mjs) para
// devolverlo al quitar la marca.
const deSiempre: Record<string, string> = {};
function enCabecera(selector: string, atributo: string, valor?: string | null): void {
  const nodo = g.document?.querySelector?.(selector);
  if (!nodo) return;
  deSiempre[selector] ??= nodo.getAttribute(atributo) ?? '';
  nodo.setAttribute(atributo, valor || deSiempre[selector]);
}

function pintar(m: MarcaPrograma | null): void {
  const d = g.document;
  if (!d?.head) return;
  // La pestana del navegador: el nombre y el icono del salon mientras su marca este puesta.
  tituloDeSiempre ??= String(d.title ?? '');
  if (m?.nombre) d.title = m.nombre;
  else if (actual?.nombre) d.title = tituloDeSiempre;
  enCabecera('link[rel="icon"]', 'href', m?.icono);
  enCabecera('link[rel="apple-touch-icon"]', 'href', m?.icono);
  enCabecera('meta[name="apple-mobile-web-app-title"]', 'content', m?.nombre);
  d.documentElement?.toggleAttribute?.('data-marca-oscura', m?.tema === 'oscuro');
  const css = cssDeMarca(m?.color);
  let hoja = d.getElementById(ID_HOJA);
  if (!css) { hoja?.remove(); return; }
  if (!hoja) {
    hoja = d.createElement('style');
    hoja.id = ID_HOJA;
    d.head.appendChild(hoja);
  }
  hoja.textContent = css;
}

let actual: MarcaPrograma | null = null;
pintar((actual = recordada()));
const oyentes = new Set<() => void>();

export const marcaActual = (): MarcaPrograma | null => actual;

export function suscribirMarca(fn: () => void): () => void {
  oyentes.add(fn);
  return () => { oyentes.delete(fn); };
}

/** Pone (o quita, con null) la marca: se pinta ya y se recuerda en este navegador. */
export function fijarMarca(nueva: MarcaPrograma | null, recordar = true): void {
  // Ajustes solo sabe del color y del logo: lo demas sigue siendo lo que ya habia.
  const m = nueva && {
    ...nueva,
    nombre: nueva.nombre ?? actual?.nombre ?? null,
    slug: nueva.slug ?? actual?.slug ?? null,
    icono: nueva.icono ?? actual?.icono ?? null,
    tema: nueva.tema ?? actual?.tema ?? null,
  };
  const igual = (actual?.color ?? null) === (m?.color ?? null) && (actual?.logo ?? null) === (m?.logo ?? null);
  pintar(m);
  actual = m;
  if (recordar) {
    try {
      if (m) g.window?.localStorage?.setItem(clave(), JSON.stringify(m));
      else g.window?.localStorage?.removeItem(clave());
    } catch { /* sin almacen: vale para esta visita */ }
  }
  if (!igual) for (const fn of oyentes) fn();
}
