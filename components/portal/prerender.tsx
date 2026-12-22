// Lo que el build deja pintado en el HTML de una web propia (scripts/build-portal.mjs). Corre en Node:
// aqui no hay `window`, y nada puede llevar `style={...}`, porque la CSP de estas paginas no admite
// estilos en linea en el HTML.

import { renderToStaticMarkup } from 'react-dom/server';
import type { PaginaNegocio } from '@/lib/negocio/enlaces';
import type { WebNegocio } from '@/lib/portal/web';
import { Inicio } from './inicio/Inicio';
import { MarcoSitio } from './sitio';
import { Cargando } from './ui';

const DEL_SITIO: Record<string, PaginaNegocio> = { inicio: 'inicio', reserva: 'reservar', club: 'club', tienda: 'tienda', domicilio: 'domicilio' };

export function pintar(pagina: string, web: WebNegocio): string {
  const actual = DEL_SITIO[pagina];
  // La cita, los pagos y las demas tienen su propio marco: les basta el esqueleto de la plantilla.
  if (!actual) return '';
  const html = renderToStaticMarkup(
    <MarcoSitio marca={web} propio actual={actual}>{pagina === 'inicio' ? <Inicio datos={web} propio /> : <Cargando />}</MarcoSitio>,
  );
  if (/\sstyle="/.test(html)) throw new Error(`La portada de ${web.slug} lleva estilos en linea y la CSP los bloquea`);
  return html;
}
