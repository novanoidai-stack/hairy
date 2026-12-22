// Las direcciones publicas de un negocio, en un solo sitio.
//
// Todo negocio tiene sus paginas en www.mechaa.es/app/<pagina>/<slug>. El que tiene web propia
// (negocio_web, la enciende el staff) las tiene ademas en su direccion, cortas: /reservar, /club...
// El programa (enlaces, carteles, QR) y las paginas publicas componen las direcciones con esto. Si
// cambias una ruta, cambia tambien vercel.json: lo comprueba scripts/vigilantes/web-propia.test.mjs.
//
// No importa nada: entra en el bundle del portal y en el de la app.

export type PaginaNegocio = 'inicio' | 'reservar' | 'club' | 'tienda' | 'domicilio';

export interface PaginasNegocio {
  inicio: boolean;
  reservar: boolean;
  domicilio: boolean;
  club: boolean;
  // El nombre que le ha puesto el negocio (Tienda, Cartas...). Null: no tiene o esta vacia.
  tienda: string | null;
}

// Lo que devuelve marca_negocio() en la base de datos, venga de donde venga.
export interface MarcaNegocio {
  slug: string;
  nombre: string | null;
  // Peluqueria, barberia... (lib/negocio/perfil.ts). Null si no lo ha dicho.
  tipo?: string | null;
  logo: string | null;
  color: string | null;
  direccion: string | null;
  telefono: string | null;
  idioma: string | null;
  tema: 'claro' | 'oscuro';
  dominio: string | null;
  icono: string | null;
  paginas: PaginasNegocio;
}

export const ORIGEN_GENERAL = 'https://www.mechaa.es';

const EN_LA_APP: Record<PaginaNegocio, string> = { inicio: 'inicio', reservar: 'r', club: 'club', tienda: 'tienda', domicilio: 'domicilio' };

// La tienda se puede llamar de tres maneras en su direccion. Con otro nombre, /tienda.
export const RUTAS_TIENDA = ['tienda', 'cartas', 'productos'] as const;

export function rutaTienda(nombre: string | null | undefined): string {
  const limpio = (nombre ?? '').trim().toLowerCase();
  return (RUTAS_TIENDA as readonly string[]).includes(limpio) ? limpio : 'tienda';
}

type Direccion = { slug: string; dominio?: string | null; paginas?: Partial<PaginasNegocio> | null };

/** La ruta dentro del sitio. `propio`: estamos en la direccion del negocio. */
export function rutaNegocio(m: Direccion, pagina: PaginaNegocio, propio: boolean): string {
  if (!propio) return `/app/${EN_LA_APP[pagina]}/${encodeURIComponent(m.slug)}`;
  return `/${pagina === 'tienda' ? rutaTienda(m.paginas?.tienda) : pagina}`;
}

/** La direccion entera, para mandarla o imprimirla. `extra`: `?amigo=...` o `#llave`. */
export function urlNegocio(m: Direccion, pagina: PaginaNegocio, extra = ''): string {
  // Sin portada no hay `/inicio` que ensenar: la direccion pelada lleva a su web.
  if (m.dominio) return `https://${m.dominio}${pagina === 'inicio' ? '' : rutaNegocio(m, pagina, true)}${extra}`;
  return `${ORIGEN_GENERAL}${rutaNegocio(m, pagina, false)}${extra}`;
}

/** Donde esta, en el mapa del movil. */
export function enlaceMapa(direccion: string, ciudad?: string | null): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([direccion, ciudad].filter(Boolean).join(', '))}`;
}

/** Como se lee en un cartel: sin https ni www. */
export function urlCorta(url: string): string {
  return url.replace(/^https:\/\/(www\.)?/, '').replace(/[?#].*$/, '');
}
