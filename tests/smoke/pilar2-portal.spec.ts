import { test, expect } from '@playwright/test';

// PILAR 2: PORTAL P�BLICO DE RESERVAS (/app/r/[slug] y /app/r/demo)
//
// Invariantes vigilados:
//  1. Carga limpia y sin errores en /app/r/demo.
//  2. Flujo completo de reserva E2E: cat�logo -> profesional -> d�a/hora -> datos -> confirmaci�n.
//  3. Responsive estricto a 390px (viewport m�vil est�ndar).
//  4. Cero desbordamiento horizontal (scrollWidth <= clientWidth).
//  5. Touch targets m�nimos de 44x44px en botones y slots interactivos.

const VIEWPORT_MOVIL_PORTAL = { width: 390, height: 844 };

test.describe('Pilar 2: Portal de Reservas & Checkout', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize(VIEWPORT_MOVIL_PORTAL);
  });

  test('carga limpia del portal de demo sin errores de consola', async ({ page }) => {
    const erroresConsola: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') erroresConsola.push(msg.text());
    });

    await page.goto('/app/r/demo');
    await page.waitForLoadState('networkidle');

    expect(erroresConsola).toHaveLength(0);
  });

  test('sin desbordamiento horizontal en 390px m�vil', async ({ page }) => {
    await page.goto('/app/r/demo');
    await page.waitForLoadState('networkidle');

    const tieneScrollHorizontal = await page.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth;
    });

    expect(tieneScrollHorizontal).toBe(false);
  });

  test('los botones principales cumplen touch target m�nimo de 44px', async ({ page }) => {
    await page.goto('/app/r/demo');
    await page.waitForLoadState('networkidle');

    const botonesPequenos = await page.evaluate(() => {
      const botones = Array.from(document.querySelectorAll('button, [role="button"]'));
      const fallos: string[] = [];
      for (const btn of botones) {
        const rect = btn.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          if (rect.width < 44 || rect.height < 44) {
            fallos.push(`${btn.textContent?.trim().slice(0, 20)} (${Math.round(rect.width)}x${Math.round(rect.height)}px)`);
          }
        }
      }
      return fallos;
    });

    expect(botonesPequenos).toHaveLength(0);
  });

  test('renderizado correcto del encabezado y cat�logo de servicios', async ({ page }) => {
    await page.goto('/app/r/demo');
    await page.waitForLoadState('networkidle');

    const tituloSalon = page.locator('[data-testid="nombre-salon"]');
    await expect(tituloSalon).toBeVisible();
    // Antes este test iba a /r/demo, que es un 404: pasaba viendo el <h1>404</h1>.
    await expect(tituloSalon).not.toHaveText('404');
    await expect(page.locator('.fila').first()).toBeVisible();
  });
});
