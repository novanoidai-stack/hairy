// Genera /guias (indice) y /guias/<slug> a partir de guias.mjs.
import { writeFileSync, existsSync, rmSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { root, BASE_URL } from './data.mjs';
import { GUIAS } from './guias.mjs';
import { pageHtml, breadcrumbJsonLd, esc } from './render.mjs';

const OUT = join(root, 'web', 'guias');
const ESTILO = '<link rel="stylesheet" href="/assets/seo-landing.css" />\n<link rel="stylesheet" href="/assets/seo-guias.css" />';

const fechaLarga = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Madrid' });

/** Escapa y despues convierte [texto](/ruta). Solo rutas propias. */
export function conEnlaces(texto) {
  return esc(texto).replace(/\[([^\]]+)\]\((\/[^)\s]*)\)/g, '<a href="$2">$1</a>');
}

const ancla = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const CALCULADORA = `<form class="g-calc" id="calc-precio" autocomplete="off">
  <div class="g-calc-campos">
    <label>Gastos del salón al mes, con sueldos y sin producto <span><input name="gastos" inputmode="decimal" value="6500" /> €</span></label>
    <label>Personas que atienden <span><input name="personas" inputmode="numeric" value="2" /></span></label>
    <label>Horas a la semana de cada una <span><input name="horas" inputmode="decimal" value="40" /> h</span></label>
    <label>Ocupación <span><input name="ocupacion" inputmode="numeric" value="70" /> %</span></label>
    <label>Minutos de trabajo del servicio <span><input name="minutos" inputmode="numeric" value="75" /> min</span></label>
    <label>Minutos de reposo que no aprovechas <span><input name="reposo" inputmode="numeric" value="0" /> min</span></label>
    <label>Producto que gastas <span><input name="producto" inputmode="decimal" value="9" /> €</span></label>
    <label>Margen que quieres ganar <span><input name="margen" inputmode="numeric" value="15" /> %</span></label>
  </div>
  <output class="g-calc-total" aria-live="polite">
    <span>Precio con IVA</span>
    <strong data-sale="pvp">60,51 €</strong>
    <small><span data-sale="minuto">0,45 €</span> por minuto. Por debajo de <span data-sale="suelo">51,43 €</span> pierdes dinero.</small>
  </output>
</form>`;

function bloque(b) {
  if (b.h2) return `<h2 class="seo-h2" id="${ancla(b.h2)}">${esc(b.h2)}</h2>`;
  if (b.p) return `<p>${conEnlaces(b.p)}</p>`;
  if (b.nota) return `<p class="seo-fuente">${conEnlaces(b.nota)}</p>`;
  if (b.lista) return `<ul>\n${b.lista.map((x) => `  <li>${conEnlaces(x)}</li>`).join('\n')}\n</ul>`;
  if (b.pasos) return `<ol>\n${b.pasos.map((x) => `  <li>${conEnlaces(x)}</li>`).join('\n')}\n</ol>`;
  if (b.tabla) {
    const { cabecera, filas } = b.tabla;
    return `<div class="g-tabla"><table class="seo-cmp">
  <thead><tr>${cabecera.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead>
  <tbody>
${filas.map((f) => `    <tr>${f.map((c, i) => (i === 0 ? `<th scope="row">${esc(c)}</th>` : `<td data-col="${esc(cabecera[i])}">${esc(c)}</td>`)).join('')}</tr>`).join('\n')}
  </tbody>
</table></div>`;
  }
  if (b.plantilla) {
    return `<figure class="g-plantilla">
  <figcaption>${esc(b.plantilla.titulo)}<button type="button" data-copiar>Copiar</button></figcaption>
  <pre>${esc(b.plantilla.texto)}</pre>
</figure>`;
  }
  if (b.calculadora === 'precio') return CALCULADORA;
  throw new Error(`[generate-guias] bloque desconocido: ${JSON.stringify(b).slice(0, 80)}`);
}

function tarjeta(g) {
  return `<a class="g-tarjeta" href="/guias/${g.slug}"><h3>${esc(g.titulo)}</h3><p>${esc(g.description)}</p></a>`;
}

function guiaHtml(g) {
  const ruta = `/guias/${g.slug}`;
  const indice = g.bloques.filter((b) => b.h2).map((b) => `<li><a href="#${ancla(b.h2)}">${esc(b.h2)}</a></li>`).join('');
  const otras = GUIAS.filter((x) => x.slug !== g.slug).slice(0, 3);
  const cuerpo = `${ESTILO}
<nav class="seo-crumb" aria-label="Migas de pan"><a href="/">Inicio</a> &rsaquo; <a href="/guias">Guías</a></nav>
<article class="g-articulo">
<h1 class="seo-h1">${esc(g.titulo)}</h1>
<p class="seo-lead">${esc(g.entradilla)}</p>
<p class="g-fecha">Revisada el <time datetime="${g.revisada}">${fechaLarga(g.revisada)}</time></p>
<nav class="g-indice" aria-label="En esta guía"><ul>${indice}</ul></nav>
${g.bloques.map(bloque).join('\n')}
<h2 class="seo-h2" id="preguntas">Preguntas frecuentes</h2>
<div class="seo-faq">
${g.faqs.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('\n')}
</div>
</article>
<section class="seo-cta">
  <div><h2>Esto, ya hecho</h2><p>${esc(g.producto)}</p></div>
  <a href="/acceso.html#signup">Probar un mes gratis</a>
</section>
<h2 class="seo-h2">Más guías</h2>
<div class="g-rejilla">
${otras.map(tarjeta).join('\n')}
</div>
<script src="/assets/guias.js" defer></script>`;
  return pageHtml({
    title: g.title, description: g.description, path: ruta, active: 'guias', bodyHtml: cuerpo,
    jsonLd: [
      {
        '@context': 'https://schema.org', '@type': 'Article', '@id': `${BASE_URL}${ruta}#articulo`,
        headline: g.titulo, description: g.description, inLanguage: 'es',
        datePublished: g.publicada, dateModified: g.revisada, mainEntityOfPage: `${BASE_URL}${ruta}`,
        image: `${BASE_URL}/og-image.jpg`,
        author: { '@type': 'Organization', '@id': `${BASE_URL}/#organization`, name: 'Mecha', url: `${BASE_URL}/` },
        publisher: { '@type': 'Organization', '@id': `${BASE_URL}/#organization`, name: 'Mecha', logo: { '@type': 'ImageObject', url: `${BASE_URL}/logo.png` } },
      },
      { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: g.faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
      breadcrumbJsonLd([{ name: 'Inicio', path: '/' }, { name: 'Guías', path: '/guias' }, { name: g.titulo, path: ruta }]),
    ],
  });
}

function indiceHtml() {
  return pageHtml({
    title: 'Guías para llevar una peluquería | Mecha',
    description: 'Guías prácticas para peluquerías y barberías: poner precios, organizar la agenda, plantillas de WhatsApp, política de cancelación, fichas de color y más.',
    path: '/guias', active: 'guias',
    bodyHtml: `${ESTILO}
<h1 class="seo-h1">Guías para llevar tu salón</h1>
<p class="seo-lead">Precios, agenda, mensajes y fichas. Con plantillas para copiar y sin tener que contratar nada.</p>
<div class="g-rejilla">
${GUIAS.map(tarjeta).join('\n')}
</div>`,
    jsonLd: [
      { '@context': 'https://schema.org', '@type': 'CollectionPage', '@id': `${BASE_URL}/guias#coleccion`, url: `${BASE_URL}/guias`, name: 'Guías para llevar una peluquería', inLanguage: 'es',
        mainEntity: { '@type': 'ItemList', itemListElement: GUIAS.map((g, i) => ({ '@type': 'ListItem', position: i + 1, url: `${BASE_URL}/guias/${g.slug}`, name: g.titulo })) } },
      breadcrumbJsonLd([{ name: 'Inicio', path: '/' }, { name: 'Guías', path: '/guias' }]),
    ],
  });
}

export function generateGuias() {
  if (existsSync(OUT)) rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'index.html'), indiceHtml(), 'utf8');
  for (const g of GUIAS) {
    mkdirSync(join(OUT, g.slug), { recursive: true });
    writeFileSync(join(OUT, g.slug, 'index.html'), guiaHtml(g), 'utf8');
  }
  console.log(`[generate-guias] ${GUIAS.length} guias generadas.`);
  return GUIAS.map((g) => ({ slug: g.slug, path: `/guias/${g.slug}` }));
}
