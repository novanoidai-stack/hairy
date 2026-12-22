// Páginas de ciudad (local SEO programático): /peluquerias-en-<ciudad>.
// Agrupa los salones del directorio por ciudad y genera una pagina indexable
// por ciudad ("Peluquerias en Madrid", etc.). CollectionPage + ItemList.
//
// Una ciudad sin salones lleva `noindex` y no entra en el sitemap (22 dic 2026): 51 paginas iguales que
// decian «todavia no hay salones de X» son paginas puerta para Google, y arrastran a las que si valen.
// En cuanto entra un salon de esa ciudad, el build la vuelve a ofrecer sola.

import { writeFileSync, existsSync, rmSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { root, BASE_URL, agruparPorCiudad } from './data.mjs';
import { pageHtml, breadcrumbJsonLd, esc } from './render.mjs';

const OUT_ROOT = join(root, 'web');

const CARD_STYLE = `<link rel="stylesheet" href="/assets/seo-ciudad.css" />`;

function starRow(s) {
  if (Number(s.valoracion) > 0 && Number(s.resenas) > 0) {
    return `<span class="star">★ ${esc(String(s.valoracion).replace('.', ','))}</span><span>${esc(s.resenas)} ${Number(s.resenas) === 1 ? 'reseña' : 'reseñas'}</span>`;
  }
  return `<span class="seo-apagado">Nuevo en Mecha</span>`;
}

function salonCard(s) {
  const addr = [s.direccion, s.ciudad].filter(Boolean).join(', ');
  return `<a class="seo-card" href="/salon/${esc(s.slug)}">
    <h3>${esc(s.nombre)}</h3>
    <div class="meta">${starRow(s)}</div>
    ${addr ? `<div class="addr">${esc(addr)}</div>` : ''}
    <span class="go">Ver salón y reservar &rarr;</span>
  </a>`;
}

function cityPageHtml(grupo) {
  const { ciudad, provincia, salones, citySlug } = grupo;
  const path = `/peluquerias-en-${citySlug}`;
  const titulo = `Peluquerías y barberías en ${ciudad}: reserva cita online | Mecha`;
  const descripcion = salones.length > 0
    ? `Peluquerías, barberías y centros de estética de ${ciudad}${provincia && provincia !== ciudad ? ` (${provincia})` : ''} con reserva online: servicios, precios y huecos libres.`
    : `Todavía no hay salones de ${ciudad} con reserva online en Mecha.`;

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
      name: `Peluquerías en ${ciudad}`,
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
      isPartOf: { '@type': 'WebSite', '@id': `${BASE_URL}/#website`, name: 'Mecha', url: `${BASE_URL}/` },
      about: itemList,
      inLanguage: 'es'
    };

    jsonLdBlocks.push(collectionPage, itemList, breadcrumb);

    bodyContent = `
<nav class="seo-crumb" aria-label="Migas de pan"><a href="/">Inicio</a> &rsaquo; <a href="/salones">Directorio</a> &rsaquo; ${esc(ciudad)}</nav>
<h1 class="seo-h1">Peluquerías y barberías en ${esc(ciudad)} <span class="em">con reserva online</span></h1>
<p class="seo-intro">${n} ${n === 1 ? 'salón trabaja con Mecha en' : 'salones trabajan con Mecha en'} ${esc(ciudad)}: mira sus servicios, precios y valoraciones y pide cita online a la hora que te venga bien. Reservas directamente en la agenda del salón, sin llamadas ni intermediarios.</p>
<div class="seo-grid">
${salones.map(salonCard).join('\n')}
</div>
<section class="seo-cta">
  <div>
    <h2>¿Tienes un salón en ${esc(ciudad)}?</h2>
    <p>Mecha es el software con el que estos salones llevan su agenda, su caja y sus clientas sin comisiones por cita. Aparecer en este directorio va incluido.</p>
  </div>
  <a href="/#precios">Activar mi salón</a>
</section>`;
  } else {
    // Sin salones: se dice y se lleva al directorio. No se indexa.
    const collectionPage = {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      '@id': `${BASE_URL}${path}#collection`,
      url: `${BASE_URL}${path}`,
      name: titulo,
      description: descripcion,
      isPartOf: { '@type': 'WebSite', '@id': `${BASE_URL}/#website`, name: 'Mecha', url: `${BASE_URL}/` },
      inLanguage: 'es'
    };

    jsonLdBlocks.push(collectionPage, breadcrumb);

    bodyContent = `
<nav class="seo-crumb" aria-label="Migas de pan"><a href="/">Inicio</a> &rsaquo; <a href="/salones">Directorio</a> &rsaquo; ${esc(ciudad)}</nav>
<h1 class="seo-h1">Peluquerías y barberías en ${esc(ciudad)} <span class="em">con cita online</span></h1>
<p class="seo-intro">Todavía no hay salones de ${esc(ciudad)}${provincia ? ` (${esc(provincia)})` : ''} en Mecha. Mira los que ya reservan online en <a href="/salones">el directorio</a>.</p>


<div class="seo-city-hub">
  <h2>Por qué reservar en un salón con Mecha</h2>
  <p><strong>Cero esperas:</strong> Reservas directamente en los huecos reales de la agenda del salón, también de noche y en festivos.</p>
  <p><strong>Precios transparentes:</strong> Consulta el precio cerrado y la duración exacta de cada servicio antes de confirmar.</p>
  <p><strong>Tus datos protegidos:</strong> Mecha no comparte tus datos con plataformas de terceros ni te enviará publicidad no deseada de otros negocios.</p>
</div>

<section class="seo-cta">
  <div>
    <h2>¿Diriges una peluquería o barbería en ${esc(ciudad)}?</h2>
    <p>Mecha te da agenda con tiempos de reposo, reservas online sin comisiones, caja y libro de tickets encadenado. Sería el primero de ${esc(ciudad)} en el directorio.</p>
  </div>
  <a href="/#contacto">Probar Mecha 1 mes gratis</a>
</section>`;
  }

  return pageHtml({
    title: titulo,
    description: descripcion,
    path,
    robots: n > 0 ? undefined : 'noindex, follow',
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
