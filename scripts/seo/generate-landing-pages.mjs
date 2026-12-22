// Render de las paginas SEO de long-tail (nicho, modulo, comparativa) a partir
// del spec pages.mjs. Genera web/<slug>/index.html con H1, lead, bloques,
// tabla comparativa (si aplica), FAQ visible y JSON-LD (SoftwareApplication o
// WebPage+Article, FAQPage, BreadcrumbList).

import { writeFileSync, existsSync, rmSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { root, BASE_URL } from './data.mjs';
import { LANDING_PAGES } from './pages.mjs';
import { GUIAS } from './guias.mjs';
import { pageHtml, breadcrumbJsonLd, esc } from './render.mjs';

const OUT_ROOT = join(root, 'web');

const STYLE = `<link rel="stylesheet" href="/assets/seo-landing.css" />`;

function faqVisible(faqs) {
  return `<div class="seo-faq" id="faq">
${faqs.map(f => `    <details>
      <summary>${esc(f.q)}</summary>
      <p>${esc(f.a)}</p>
    </details>`).join('\n')}
  </div>`;
}

function comparisonTable(rows, competidor) {
  return `<table class="seo-cmp">
    <thead><tr><th>Aspecto</th><th class="col-mecha">Mecha</th><th>${esc(competidor)}</th></tr></thead>
    <tbody>
${rows.map(r => `      <tr><td>${esc(r.aspecto)}</td><td class="col-mecha">${esc(r.mecha)}</td><td>${esc(r.otro)}</td></tr>`).join('\n')}
    </tbody>
  </table>`;
}

function softwareAppJsonLd(page, path) {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    '@id': `${BASE_URL}${path}#software`,
    name: 'Mecha',
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web (ordenador, tableta y móvil)',
    url: `${BASE_URL}${path}`,
    inLanguage: 'es',
    description: page.description,
    offers: {
      '@type': 'Offer',
      price: '39.00',
      priceCurrency: 'EUR',
      url: `${BASE_URL}/#precios`
    }
  };
}

function faqPageJsonLd(faqs) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(f => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a }
    }))
  };
}

function landingBody(page, path) {
  const parts = [];
  parts.push(`<nav class="seo-crumb" aria-label="Migas de pan"><a href="/">Inicio</a> &rsaquo; <a href="/especificaciones.html">Mecha</a> &rsaquo; ${esc(page.h1.split(':')[0].split(' — ')[0])}</nav>`);
  // H1: soporta marca de acento .em si la h1 contiene "sin comisiones"
  const h1Html = page.h1.replace(/sin comisiones/gi, '<span class="em">sin comisiones</span>')
    .replace(/con IA/gi, '<span class="em">con IA</span>');
  parts.push(`<h1 class="seo-h1">${escHtml(h1Html)}</h1>`);
  parts.push(`<p class="seo-lead">${esc(page.lead)}</p>`);

  if (page.bullets && page.bullets.length) {
    parts.push(`<h2 class="seo-h2">${page.tipo === 'comparativa' ? 'Qué cambia con Mecha' : (page.tituloBloques || 'Qué incluye')}</h2>`);
    parts.push(`<div class="seo-feat">
${page.bullets.map(b => `      <div class="seo-item"><h3>${esc(b.titulo)}</h3><p>${esc(b.texto)}</p></div>`).join('\n')}
    </div>`);
  }

  if (page.fuente && !page.comparativa) parts.push(`<p class="seo-fuente">${esc(page.fuente)}</p>`);

  if (page.comparativa && page.comparativa.length) {
    parts.push(`<h2 class="seo-h2">Mecha vs ${esc(page.competidor)}, cara a cara</h2>`);
    parts.push(comparisonTable(page.comparativa, page.competidor));
    if (page.fuente) parts.push(`<p class="seo-fuente">${esc(page.fuente)}</p>`);
  }

  if (page.faqs && page.faqs.length) {
    parts.push(`<h2 class="seo-h2">Preguntas frecuentes</h2>`);
    parts.push(faqVisible(page.faqs));
  }

  // Enlaces internos: cada landing lleva a tres hermanas y a tres guias (rotan para repartir).
  const pos = LANDING_PAGES.indexOf(page);
  const hermanas = [1, 2, 3].map(n => LANDING_PAGES[(pos + n) % LANDING_PAGES.length]);
  const guias = [0, 1, 2].map(n => GUIAS[(pos + n) % GUIAS.length]);
  parts.push(`<h2 class="seo-h2">Sigue leyendo</h2>
  <ul class="seo-enlaces">
${guias.map(g => `    <li><a href="/guias/${g.slug}">${esc(g.titulo)}</a></li>`).join('\n')}
${hermanas.map(h => `    <li><a href="/${h.slug}">${esc(h.h1)}</a></li>`).join('\n')}
  </ul>`);

  parts.push(`<section class="seo-cta">
    <div><h2>Pruébalo un mes gratis</h2><p>Sin tarjeta, sin permanencia y sin comisión por reserva. Te ayudamos a traer tus clientes desde ${page.tipo === 'comparativa' ? esc(page.competidor) : 'tu programa actual'}.</p></div>
    <a href="/acceso.html#signup">Empezar gratis</a>
  </section>`);

  return `${STYLE}\n${parts.join('\n')}`;
}

// esc pero permitiendo las marcas <span class="em"> que ya inyectamos con escape previo.
function escHtml(html) {
  // Solo se permite <span class="em">...</span>; el resto del texto ya viene del spec (controlado).
  // Para seguridad, escapamos todo y luego rehabilitamos la marca concreta.
  return esc(html).replace(/&lt;span class=&quot;em&quot;&gt;/g, '<span class="em">').replace(/&lt;\/span&gt;/g, '</span>');
}

function landingPageHtml(page) {
  const path = `/${page.slug}`;
  const jsonLd = [];

  if (page.tipo === 'comparativa') {
    jsonLd.push({
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      '@id': `${BASE_URL}${path}#webpage`,
      url: `${BASE_URL}${path}`,
      name: page.title,
      description: page.description,
      inLanguage: 'es',
      isPartOf: { '@type': 'WebSite', '@id': `${BASE_URL}/#website`, name: 'Mecha', url: `${BASE_URL}/` },
      about: softwareAppJsonLd(page, path)
    });
  } else {
    jsonLd.push(softwareAppJsonLd(page, path));
  }

  if (page.faqs && page.faqs.length) jsonLd.push(faqPageJsonLd(page.faqs));

  jsonLd.push(breadcrumbJsonLd([
    { name: 'Inicio', path: '/' },
    { name: 'Mecha', path: '/especificaciones.html' },
    { name: page.title.split(' | ')[0], path }
  ]));

  return pageHtml({
    title: page.title,
    description: page.description,
    path,
    jsonLd,
    bodyHtml: landingBody(page, path)
  });
}

/**
 * Genera todas las landings. Devuelve [{ slug, path }].
 * Limpia los directorios de landings previos (los slugs conocidos del spec).
 */
export function generateLandingPages() {
  // Limpieza de landings previas por slug conocido.
  for (const page of LANDING_PAGES) {
    const dir = join(OUT_ROOT, page.slug);
    if (existsSync(dir)) {
      try { rmSync(dir, { recursive: true, force: true }); } catch (_) { /* ignore */ }
    }
  }

  const escritos = [];
  for (const page of LANDING_PAGES) {
    const dir = join(OUT_ROOT, page.slug);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), landingPageHtml(page), 'utf8');
    escritos.push({ slug: page.slug, path: `/${page.slug}` });
  }
  console.log(`[generate-landing-pages] ${escritos.length} landings generadas.`);
  return escritos;
}
