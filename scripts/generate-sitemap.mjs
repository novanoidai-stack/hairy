// Genera dinámicamente web/sitemap.xml y web/sitemap-marketplace.xml con URLs canónicas HTTPS.
// Enumera: páginas estáticas + fichas de salón + páginas de ciudad + landings
// + guias + ciudad y ciudad x servicio donde hay algun salon (el resto lleva noindex).
//
// Autocontenido: se puede ejecutar solo (lo usa el test challenger y postbuild).

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { root, BASE_URL, fetchSalones, agruparPorCiudad } from './seo/data.mjs';
import { LANDING_PAGES, LANDINGS_REVISADAS } from './seo/pages.mjs';
import { GUIAS } from './seo/guias.mjs';
import { seIndexa } from './seo/generate-seo-pages.mjs';
import { SERVICIOS_TECNICOS } from './seo/services-data.mjs';

function xmlEscape(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function formatUrlset(routes) {
  const urlsXml = routes.map(r => `  <url>
    <loc>${xmlEscape(r.loc)}</loc>
    <lastmod>${r.lastmod}</lastmod>
    <changefreq>${r.changefreq}</changefreq>
    <priority>${r.priority}</priority>
  </url>`).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlsXml}
</urlset>
`;
}

// `lastmod` dice cuando cambio la pagina, no cuando se compilo: si todas dicen «hoy» en cada despliegue,
// Google deja de hacer caso al dato. Las fechas escritas a mano se tocan al cambiar el contenido.
const REVISADAS = { portada: '2026-12-22', funciones: '2026-12-22', calculadoras: '2026-12-22' };

function buildSitemaps(salones) {
  const today = new Date().toISOString().split('T')[0];
  const ruta = (loc, lastmod, changefreq = 'monthly', priority = '0.8') => ({ loc: `${BASE_URL}${loc}`, lastmod, changefreq, priority });

  // 1. Portada, directorio y herramientas
  const coreRoutes = [
    ruta('/', REVISADAS.portada, 'weekly', '1.0'),
    ruta('/especificaciones.html', REVISADAS.funciones),
    ruta('/calculadora-comisiones', REVISADAS.calculadoras),
    ruta('/calculadora-ahorro-comisiones', REVISADAS.calculadoras),
    ruta('/salones', today, 'daily', '0.6'),
  ];

  // 2. Landings (nicho, modulo, comparativa) y guias
  const landingRoutes = [
    ...LANDING_PAGES.map(p => ruta(`/${p.slug}`, p.revisada || LANDINGS_REVISADAS)),
    ruta('/guias', GUIAS.map(g => g.revisada).sort().at(-1)),
    ...GUIAS.map(g => ruta(`/guias/${g.slug}`, g.revisada)),
  ];

  // 3 y 4. Ciudades y ciudad x servicio: solo donde hay salon de verdad. Lo demas lleva noindex, y una
  // URL con noindex dentro del sitemap es una contradiccion que Search Console marca como error.
  const conSalon = agruparPorCiudad(salones).filter(c => c.salones.length > 0);
  const cityRoutes = conSalon.map(c => ruta(`/peluquerias-en-${c.citySlug}`, today, 'weekly', '0.6'));
  const serviceCityRoutes = conSalon.flatMap(c => SERVICIOS_TECNICOS
    .filter(s => seIndexa(c.salones, s))
    .map(s => ruta(`/${c.citySlug}/${s.slug}`, today, 'weekly', '0.5')));

  // 5. Fichas individuales de salón (/salon/<slug>)
  const salonRoutes = salones.map(s => ({
    loc: `${BASE_URL}/salon/${s.slug}`,
    changefreq: 'weekly',
    priority: '0.8',
    lastmod: today
  }));

  // Rutas totales para sitemap.xml
  const allRoutes = [
    ...coreRoutes,
    ...landingRoutes,
    ...cityRoutes,
    ...serviceCityRoutes,
    ...salonRoutes
  ];

  // Rutas exclusivas del marketplace para sitemap-marketplace.xml
  const marketplaceRoutes = [
    { loc: `${BASE_URL}/salones`, changefreq: 'daily', priority: '1.0', lastmod: today },
    ...cityRoutes,
    ...serviceCityRoutes,
    ...salonRoutes
  ];

  return {
    sitemapXml: formatUrlset(allRoutes),
    marketplaceXml: formatUrlset(marketplaceRoutes),
    totalCount: allRoutes.length,
    marketplaceCount: marketplaceRoutes.length
  };
}

async function main() {
  const salones = await fetchSalones();
  const { sitemapXml, marketplaceXml, totalCount, marketplaceCount } = buildSitemaps(salones);

  const mainPath = join(root, 'web', 'sitemap.xml');
  const marketPath = join(root, 'web', 'sitemap-marketplace.xml');

  writeFileSync(mainPath, sitemapXml, 'utf8');
  writeFileSync(marketPath, marketplaceXml, 'utf8');

  console.log(`[generate-sitemap] ✅ sitemap.xml (${totalCount} URLs) y sitemap-marketplace.xml (${marketplaceCount} URLs) generados correctamente.`);
}

main().catch(err => {
  console.error('[generate-sitemap] Error fatal:', err);
  process.exit(1);
});
