// Plantilla y helpers de render para paginas SEO/AIO generadas (ciudad, nicho,
// modulo, comparativa). Reusa /assets/directorio.css para salir on-brand con el
// directorio sin duplicar CSS, y replica la cabecera/pie del marketplace.

import { BASE_URL } from './data.mjs';

/** Escape HTML para valores dinamicos en plantillas. */
export function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const LOGO_SVG = `<svg class="mark" viewBox="0 0 64 64" aria-hidden="true"><path d="M32 3C20 17 12 29 12 42c0 11 8 19 18 19C21 53 20 41 27 30c3-5 5-12 5-27Zm3 12c2 10 7 15 11 22 3 6 3 13-1 18 7-4 11-11 11-19 0-10-11-13-21-21Z"/></svg>`;

/** Cabecera compartida del directorio. `active` marca el enlace activo. */
export function headerHtml(active = '') {
  const link = (href, label, key, pro = false) =>
    `<a class="d-top-link${pro ? ' d-top-pro' : ''}${active === key ? ' is-active' : ''}" href="${href}">${esc(label)}</a>`;
  return `<header class="d-top">
  <div class="d-wrap d-top-in">
    <a class="d-logo" href="/" aria-label="Mecha, inicio">
      ${LOGO_SVG}
      <span class="nm">Mecha</span>
    </a>
    <span class="d-top-sp"></span>
    <a class="d-top-link" href="/salones">Buscar salones</a>
    <a class="d-top-link" href="/especificaciones.html">Qué es Mecha</a>
    ${link('/guias', 'Guías', 'guias')}
    ${link('/#precios', 'Precios', 'precios')}
    <a class="d-top-link d-top-pro" href="/acceso.html#signup">Empezar gratis</a>
  </div>
</header>`;
}

/** Pie compartido del directorio. */
export function footerHtml() {
  return `<footer class="d-foot">
  <div class="d-wrap">
    <div class="d-foot-cols">
      <div>
        <div class="marca">
          ${LOGO_SVG}
          <span class="nm">Mecha</span>
        </div>
        <p class="desc">Software de gestión para peluquerías y barberías con IA. El directorio lo forman los salones que lo usan.</p>
      </div>
      <div>
        <h4>Directorio</h4>
        <a href="/salones">Buscar salones</a>
        <a href="/salones#sec-ciudades">Por ciudad</a>
      </div>
      <div>
        <h4>Mecha</h4>
        <a href="/">Qué es Mecha</a>
        <a href="/especificaciones.html">Especificaciones</a>
        <a href="/guias">Guías para tu salón</a>
        <a href="/software-barberia">Para barberías</a>
        <a href="/software-peluqueria-a-domicilio">A domicilio</a>
        <a href="/calculadora-comisiones">Calculadora de comisiones</a>
        <a href="/#precios">Precios</a>
      </div>
      <div>
        <h4>Legal</h4>
        <a href="/privacidad.html">Privacidad</a>
        <a href="/terminos.html">Términos</a>
        <a href="/cookies.html">Cookies</a>
      </div>
    </div>
    <div class="d-foot-bajo">
      <span>&copy; ${new Date().getFullYear()} Mecha</span>
      <span>Hecho para salones, no para intermediarios.</span>
    </div>
  </div>
</footer>`;
}

/** BreadcrumbList JSON-LD. items = [{ name, path }, ...]. */
export function breadcrumbJsonLd(items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: it.name,
      item: `${BASE_URL}${it.path}`
    }))
  };
}

/**
 * Monta un documento HTML completo on-brand para una pagina generada.
 * @param {object} o
 * @param {string} o.title       <title>
 * @param {string} o.description meta description
 * @param {string} o.path        path canonico (empieza con /)
 * @param {string} [o.robots]    default 'index, follow'
 * @param {object[]} [o.jsonLd]  bloques JSON-LD ya construidos
 * @param {string} o.bodyHtml    HTML del <main>
 * @param {string} [o.ogImage]   imagen OG (por defecto /og-image.jpg)
 */
export function pageHtml(o) {
  const canonical = `${BASE_URL}${o.path}`;
  const robots = o.robots || 'index, follow, max-image-preview:large';
  const ogImage = o.ogImage || `${BASE_URL}/og-image.jpg`;
  const jsonLd = Array.isArray(o.jsonLd) ? o.jsonLd : [];
  const ldBlocks = jsonLd
    .map(b => `<script type="application/ld+json">\n${JSON.stringify(b, null, 2)}\n</script>`)
    .join('\n');

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${esc(o.title)}</title>
<meta name="description" content="${esc(o.description)}" />
<meta name="robots" content="${robots}" />
<link rel="canonical" href="${canonical}" />

<meta property="og:type" content="website" />
<meta property="og:site_name" content="Mecha" />
<meta property="og:locale" content="es_ES" />
<meta property="og:title" content="${esc(o.title)}" />
<meta property="og:description" content="${esc(o.description)}" />
<meta property="og:url" content="${canonical}" />
<meta property="og:image" content="${ogImage}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(o.title)}" />
<meta name="twitter:description" content="${esc(o.description)}" />
<meta name="twitter:image" content="${ogImage}" />

<meta name="theme-color" content="#FFFFFF" />
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<link rel="stylesheet" href="/assets/directorio.css" />
${ldBlocks}
</head>
<body class="directorio">
${headerHtml(o.active)}
<main class="d-wrap d-sec d-sec-seo">
${o.bodyHtml}
</main>
${footerHtml()}
</body>
</html>
`;
}
