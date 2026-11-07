import { test, expect } from '@playwright/test';

// PILAR 1: LANDING PAGE Y WEB PUBLICA (mechaa.es / index.html)
//
// Invariantes vigilados:
//  1. Carga limpia, sin errores de consola ni peticiones 4xx/5xx propias.
//  2. Integridad de Schema.org JSON-LD (SoftwareApplication con los precios exactos).
//  3. La FAQ del JSON-LD es la misma que se ve en pantalla.
//  4. Cero desbordamiento horizontal en moviles (360, 375 y 390 px), tambien a mitad de escena.
//  5. Las anclas de navegacion existen y las escenas estan montadas.
//  6. Sin JS en linea: sin scripts ejecutables, sin style y sin manejadores en el HTML (la CSP).
//  7. Con prefers-reduced-motion la pagina se lee entera y sin escenarios fijos.

const VIEWPORTS_MOVIL = [
  { ancho: 360, alto: 740, nombre: 'Android Compacto' },
  { ancho: 375, alto: 667, nombre: 'iPhone SE' },
  { ancho: 390, alto: 844, nombre: 'iPhone 12/13/14' },
];

test.describe('Pilar 1: Landing Page y Web Publica', () => {
  test('carga limpia sin errores de consola ni peticiones rotas', async ({ page }) => {
    const erroresConsola: string[] = [];
    const peticionesRotas: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') erroresConsola.push(msg.text());
    });
    page.on('response', (res) => {
      if (res.status() >= 400) peticionesRotas.push(`${res.status()} ${res.url()}`);
    });

    await page.goto('/index.html');
    await expect(page).toHaveTitle(/Mecha/);
    await page.waitForLoadState('networkidle');

    expect(erroresConsola).toHaveLength(0);
    expect(peticionesRotas).toHaveLength(0);
  });

  test('no carga supabase-js a un visitante nuevo', async ({ page }) => {
    const pedidos: string[] = [];
    page.on('request', (r) => pedidos.push(r.url()));
    await page.goto('/index.html');
    await page.waitForLoadState('networkidle');
    expect(pedidos.filter((u) => u.includes('supabase-2'))).toHaveLength(0);
  });

  test('datos estructurados JSON-LD validos y concordantes', async ({ page }) => {
    await page.goto('/index.html');
    const bloques = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(bloques.length).toBeGreaterThan(1);

    const nodos = bloques.map((b) => JSON.parse(b));
    const app = nodos.find((n) => n['@type'] === 'SoftwareApplication');
    expect(app, 'falta SoftwareApplication').toBeTruthy();
    expect(app['@context']).toBe('https://schema.org');
    expect(app.name).toBe('Mecha');
    expect(app.aggregateRating).toBeUndefined();
    expect(app.review).toBeUndefined();

    const precio = (nombre: string) => Number(app.offers.find((o: { name: string }) => o.name === nombre).price);
    expect(precio('Esencial')).toBe(39);
    expect(precio('Estudio')).toBe(59);
  });

  test('la FAQ del JSON-LD es la que se ve', async ({ page }) => {
    await page.goto('/index.html');
    const texto = await page.locator('#faq-jsonld').textContent();
    const faq = JSON.parse(texto || '{}');
    const preguntas = page.locator('#faq details');
    await expect(preguntas).toHaveCount(faq.mainEntity.length);
    for (const q of faq.mainEntity) {
      await expect(page.locator('#faq summary', { hasText: q.name })).toHaveCount(1);
    }
  });

  for (const vp of VIEWPORTS_MOVIL) {
    test(`sin desbordamiento horizontal en ${vp.nombre} (${vp.ancho}px)`, async ({ page }) => {
      await page.setViewportSize({ width: vp.ancho, height: vp.alto });
      await page.goto('/index.html');
      await page.waitForLoadState('networkidle');

      const alto = await page.evaluate(() => document.documentElement.scrollHeight);
      for (const fraccion of [0, 0.1, 0.2, 0.35, 0.5, 0.75, 1]) {
        await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), alto * fraccion);
        await page.waitForTimeout(120);
        const desborda = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        );
        expect(desborda, `desborda al ${fraccion * 100}% del scroll`).toBe(false);
      }
    });
  }

  test('secciones, anclas y escenas existen en el DOM', async ({ page }) => {
    await page.goto('/index.html');
    for (const ancla of ['#agenda', '#recepcionista', '#reservas', '#senal', '#todo', '#precios', '#hermano', '#faq', '#contacto']) {
      await expect(page.locator(ancla)).toHaveCount(1);
    }
    for (const escena of ['agenda', 'noche', 'portal', 'senal']) {
      await expect(page.locator(`[data-escena="${escena}"]`)).toHaveCount(1);
    }
  });

  test('el HTML no lleva nada en linea que obligue a unsafe-inline', async ({ request }) => {
    const html = await (await request.get('/index.html')).text();
    expect(html.match(/<script(?![^>]*\bsrc=)(?![^>]*application\/ld\+json)[^>]*>/gi)).toBeNull();
    expect(html.match(/<style\b/gi)).toBeNull();
    expect(html.match(/\sstyle="/gi)).toBeNull();
    expect(html.match(/\son[a-z]+="/gi)).toBeNull();
  });

  test('con prefers-reduced-motion no hay escenarios fijos y se ve el final de la historia', async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await page.goto('/index.html');
    await expect(page.locator('html')).not.toHaveClass(/con-movimiento/);
    await expect(page.locator('.ag-escenario')).not.toHaveCSS('position', 'sticky');
    await expect(page.locator('.dentro')).toBeVisible();
    await ctx.close();
  });
});
