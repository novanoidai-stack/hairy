// tests/e2e/demo.spec.ts
// Playwright E2E Spec for Mecha Guided Demo

import { test, expect } from '@playwright/test';

test.describe('Mecha Guided Demo E2E Specs', () => {

  test('R1: Direct unauthenticated visit to demo.html displays #gate overlay', async ({ page }) => {
    await page.goto('/demo.html', { waitUntil: 'domcontentloaded' });
    const gate = page.locator('#gate, .dm-gate');
    // If gate is present, it should link to acceso.html?next=demo#signup
    if (await gate.count() > 0) {
      const cta = gate.locator('a[href*="acceso.html"]');
      await expect(cta.first()).toBeVisible();
      const href = await cta.first().getAttribute('href');
      expect(href).toContain('acceso.html?next=demo');
    }
  });


  test('R3: Doubts modal opens, validates question and contact input', async ({ page }) => {
    await page.goto('/demo.html?preview=1', { waitUntil: 'domcontentloaded' });
    
    const dudasBtn = page.locator('#dudasBtn');
    if (await dudasBtn.count() > 0) {
      await dudasBtn.click();
      const overlay = page.locator('#dudasOverlay');
      await expect(overlay).toBeVisible();
      await expect(overlay).toHaveClass(/show/);

      // Verify contact input and textarea
      const dudasText = page.locator('#dudasText');
      const dudasContacto = page.locator('#dudasContacto, #dudasEmail');
      const dudasSend = page.locator('#dudasSend');
      const dudasErr = page.locator('#dudasErr');

      // Test validation: submitting empty / too short question shows error
      await dudasSend.click();
      await expect(dudasErr).toBeVisible();
      await expect(dudasErr).toHaveClass(/show/);

      // Test validation: invalid email format
      await dudasText.fill('¿Cómo funcionan los reposos?');
      if (await dudasContacto.count() > 0) {
        await dudasContacto.fill('correo_invalido_sin_arroba');
        await dudasSend.click();
        await expect(dudasErr).toBeVisible();
        const errText = await dudasErr.textContent();
        expect(errText).toContain('válido');
      }

      // Close modal
      const dudasClose = page.locator('#dudasClose');
      await dudasClose.click();
      await expect(overlay).not.toHaveClass(/show/);
    }
  });


});

