// Páginas de ciudad (local SEO programático): /peluquerias-en-<ciudad>.
// Agrupa los salones del directorio por ciudad y genera una pagina indexable
// por ciudad ("Peluquerias en Madrid", etc.). CollectionPage + ItemList.

import { writeFileSync, existsSync, rmSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { root, BASE_URL, agruparPorCiudad } from './data.mjs';
import { pageHtml, breadcrumbJsonLd, esc } from './render.mjs';

const OUT_ROOT = join(root, 'web');

const CARD_STYLE = `<link rel="stylesheet" href="/assets/seo-ciudad.css" />`;

function starRow(s) {
  if (Number(s.valoracion) > 0 && Number(s.resenas) > 0) {
    return `<span class="star">★ ${esc(String(s.valoracion).replace('.', ','))}</span><span>${esc(s.resenas)} ${Number(s.resenas) === 1 ? 'resena' : 'resenas'}</span>`;
  }
  return `<span class="seo-apagado">Nuevo en Mecha</span>`;
}

function salonCard(s) {
  const addr = [s.direccion, s.ciudad].filter(Boolean).join(', ');
  return `<a class="seo-card" href="/salon/${esc(s.slug)}">
    <h3>${esc(s.nombre)}</h3>
    <div class="meta">${starRow(s)}</div>
    ${addr ? `<div class="addr">${esc(addr)}</div>` : ''}
    <span class="go">Ver salon y reservar &rarr;</span>
  </a>`;
}

function cityPageHtml(grupo) {
  const { ciudad, provincia, salones, citySlug } = grupo;
  const path = `/peluquerias-en-${citySlug}`;
  const titulo = `Peluquerias y barberias en ${ciudad} — Reserva cita online | Mecha`;
  const descripcion = `Encuentra las mejores peluquerias, barberias y centros de estetica en ${ciudad}${provincia ? ` (${provincia})` : ''} con reserva online instantanea 24/7 sin comisiones ni esperas.`;

  const jsonLdBlocks = [];

  const breadcrumb = breadcrumbJsonLd([
    { name: 'Inicio', path: '/' },
    { name: 'Directorio de Salones', path: '/salones' },
    { name: ciudad, path }
  ]);

  let bodyContent = '';
  const n = salones.length;

  if (n > 0) {
    const itemList = {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: `Peluquerias en ${ciudad}`,
      numberOfItems: salones.length,
      itemListElement: salones.map((s, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: `${BASE_URL}/salon/${s.slug}`,
        name: s.nombre
      }))
    };

    const collectionPage = {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      '@id': `${BASE_URL}${path}#collection`,
      url: `${BASE_URL}${path}`,
      name: titulo,
      description: descripcion,
      isPartOf: { '@type': 'WebSite', '@id': `${BASE_URL}/#website`, name: 'Mecha OS', url: `${BASE_URL}/` },
      about: itemList,
      inLanguage: 'es'
    };

    jsonLdBlocks.push(collectionPage, itemList, breadcrumb);

    bodyContent = `
<nav class="seo-crumb" aria-label="Migas de pan"><a href="/">Inicio</a> &rsaquo; <a href="/salones">Directorio</a> &rsaquo; ${esc(ciudad)}</nav>
<h1 class="seo-h1">Peluquerias y barberias en ${esc(ciudad)} <span class="em">con reserva online</span></h1>
<p class="seo-intro">${n} ${n === 1 ? 'salon trabaja con Mecha en' : 'salones trabajan con Mecha en'} ${esc(ciudad)}: mira sus servicios, precios y valoraciones y pide cita online a la hora que te venga bien. Reservas directamente en la agenda del salon, sin llamadas ni intermediarios.</p>
<div class="seo-grid">
${salones.map(salonCard).join('\n')}
</div>
<section class="seo-cta">
  <div>
    <h2>Tienes un salon en ${esc(ciudad)}?</h2>
    <p>Mecha es el software con el que estos salones llevan su agenda, su caja y sus clientas sin comisiones por cita. Aparecer en este directorio va incluido.</p>
  </div>
  <a href="/#precios">Activar mi salon</a>
</section>`;
  } else {
    // Ciudad en expansion nacional GEO 150%
    const collectionPage = {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      '@id': `${BASE_URL}${path}#collection`,
      url: `${BASE_URL}${path}`,
      name: titulo,
      description: descripcion,
      isPartOf: { '@type': 'WebSite', '@id': `${BASE_URL}/#website`, name: 'Mecha OS', url: `${BASE_URL}/` },
      inLanguage: 'es'
    };

    jsonLdBlocks.push(collectionPage, breadcrumb);

    bodyContent = `
<nav class="seo-crumb" aria-label="Migas de pan"><a href="/">Inicio</a> &rsaquo; <a href="/salones">Directorio</a> &rsaquo; ${esc(ciudad)}</nav>
<h1 class="seo-h1">Peluquerias y barberias en ${esc(ciudad)} <span class="em">con cita online</span></h1>
<p class="seo-intro">Todavía no hay salones de ${esc(ciudad)}${provincia ? ` (${esc(provincia)})` : ''} en Mecha. Mira los que ya reservan online en <a href="/salones">el directorio</a>.</p>

<div class="seo-city-hub">
  <h2>Servicios populares de peluqueria y belleza en ${esc(ciudad)}</h2>
  <p>Guías de precio, duración y cuidados de los servicios más pedidos:</p>
  <div class="seo-services-pills">
    <span class="seo-pill">Corte caballero y arreglo de barba</span>
    <span class="seo-pill">Corte y peinado de mujer</span>
    <span class="seo-pill">Coloracion, Mechas y Balayage</span>
    <span class="seo-pill">Tratamientos de keratina y brillo</span>
    <span class="seo-pill">Manicura y pedicura semipermanente</span>
    <span class="seo-pill">Depilacion y tratamientos faciales</span>
  </div>
</div>

<div class="seo-city-hub">
  <h2>Por que reservar en salones Mecha en ${esc(ciudad)}</h2>
  <p><strong>Cero esperas:</strong> Reservas directamente en los huecos reales de la agenda del salon, incluso de noche o festivos gracias a la IA de WhatsApp.</p>
  <p><strong>Precios transparentes:</strong> Consulta el precio cerrado y la duracion exacta de cada servicio antes de confirmar.</p>
  <p><strong>Tus datos protegidos:</strong> Mecha no comparte tus datos con plataformas de terceros ni te enviara publicidad no deseada de otros negocios.</p>
</div>

<section class="seo-cta">
  <div>
    <h2>Diriges una peluqueria o barberia en ${esc(ciudad)}?</h2>
    <p>Mecha es el sistema operativo con IA que te da agenda con tiempos de reposo, recepcionista de WhatsApp 24/7, VeriFactu y 0% comisiones. Se el salon de referencia en ${esc(ciudad)}.</p>
  </div>
  <a href="/#contacto">Probar Mecha 1 mes gratis</a>
</section>`;
  }

  return pageHtml({
    title: titulo,
    description: descripcion,
    path,
    active: 'ciudad',
    jsonLd: jsonLdBlocks,
    bodyHtml: `${CARD_STYLE}\n${bodyContent}`
  });
}

/**
 * Genera una pagina por ciudad. Devuelve [{ citySlug, ciudad, path, count }].
 * Limpia los directorios peluquerias-en-* previos para no dejar ciudades muertas.
 */
export function generateCityPages(salones) {
  const grupos = agruparPorCiudad(salones);
  if (grupos.length === 0) {
    console.warn('[generate-city-pages] Sin ciudades en los salones; saltando.');
    return [];
  }

  // Limpieza de paginas de ciudad previas (directorio peluquerias-en-*).
  try {
    for (const entry of readdirSync(OUT_ROOT)) {
      if (entry.startsWith('peluquerias-en-')) {
        const p = join(OUT_ROOT, entry);
        if (statSync(p).isDirectory()) rmSync(p, { recursive: true, force: true });
      }
    }
  } catch (_) { /* best-effort */ }

  const escritos = [];
  for (const grupo of grupos) {
    const dir = join(OUT_ROOT, `peluquerias-en-${grupo.citySlug}`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), cityPageHtml(grupo), 'utf8');
    escritos.push({ citySlug: grupo.citySlug, ciudad: grupo.ciudad, path: `/peluquerias-en-${grupo.citySlug}`, count: grupo.salones.length });
  }
  console.log(`[generate-city-pages] ${escritos.length} paginas de ciudad generadas.`);
  return escritos;
}
