#!/usr/bin/env node
// Abre citas y el compositor en la demo y captura lo que se ve. Complementa a
// capturar-pantallas.mjs, que solo enseña las pantallas en reposo.
//
//   node scripts/capturar-cita.mjs <carpeta> <puerto> [--movil] [escenario ...]
//
// Sirve con `node scripts/serve-web.mjs`. Escribe en la demo como lo haria una
// persona: la demo se regenera sola cada dos horas.

import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const args = process.argv.slice(2);
const movil = args.includes('--movil');
const pos = args.filter((a) => !a.startsWith('--'));
const carpeta = pos[0] ?? '/tmp/capturas-cita';
const puerto = pos[1] ?? '8102';
const pedidos = pos.slice(2);
// --reloj=2026-11-07T09:30:00+01:00 fija la hora: las citas de la demo tienen hora y lo
// que toca hacer con una cita depende de ella.
const reloj = args.find((a) => a.startsWith('--reloj='))?.slice('--reloj='.length);
const BASE = `http://localhost:${puerto}`;

mkdirSync(carpeta, { recursive: true });
const navegador = await chromium.launch();
const pagina = await navegador.newPage({
  viewport: movil ? { width: 390, height: 844 } : { width: 1440, height: 900 },
  deviceScaleFactor: movil ? 2 : 1,
  isMobile: movil,
  hasTouch: movil,
});
if (reloj) await pagina.clock.setFixedTime(new Date(reloj));
const errores = [];
pagina.on('pageerror', (e) => errores.push(e.message.slice(0, 200)));
pagina.on('console', (m) => {
  if (m.type() === 'error' && !/favicon|404|ERR_/.test(m.text())) errores.push(`consola: ${m.text().slice(0, 200)}`);
});

await pagina.goto(`${BASE}/demo.html?share=1`, { waitUntil: 'domcontentloaded' });
await pagina.waitForTimeout(2500);
await pagina.getByText('Prefiero explorar por libre').click({ timeout: 15000 }).catch(() => {});
await pagina.getByRole('button', { name: 'Rechazar' }).first().click({ timeout: 3000 }).catch(() => {});
await pagina.waitForTimeout(4000);
await pagina.evaluate(() => {
  const f = document.getElementById('appFrame');
  for (let e = f; e && e !== document.body; e = e.parentElement) {
    for (const hermano of e.parentElement.children) if (hermano !== e) hermano.style.display = 'none';
    e.style.transform = 'none';
    e.style.position = 'static';
  }
  f.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:99999;border:0;background:#fff';
});
const marco = () => pagina.frames().find((f) => f.url().includes('/app')) ?? pagina.mainFrame();
const foto = async (nombre) => {
  await pagina.waitForTimeout(500);
  await pagina.screenshot({ path: path.join(carpeta, `${nombre}${movil ? '-movil' : ''}.png`) });
  console.log(`  ${nombre}`);
};
const agenda = async () => {
  await marco().goto(`${BASE}/app/?demo=1`, { waitUntil: 'domcontentloaded' }).catch(() => {});
  await pagina.waitForTimeout(3500);
};
const cerrar = async () => {
  await marco().locator('[aria-label="Cerrar"]').first().click({ timeout: 2000 }).catch(() => {});
  await pagina.waitForTimeout(300);
};
/** Abre la primera cita en ese estado, o la primera que haya. */
const abrir = async (estado) => {
  const f = marco();
  const selector = estado ? `[data-mecha-cita][data-mecha-estado="${estado}"]` : '[data-mecha-cita]';
  await f.locator(selector).first().click({ timeout: 6000 });
  await pagina.waitForTimeout(1200);
};
/** Pasa la agenda al dia siguiente, donde la demo tiene citas confirmadas. */
const manana = async () => {
  const f = marco();
  await f.getByRole('button', { name: /siguiente|mañana/i }).first().click({ timeout: 1500 }).catch(() => {});
  await pagina.waitForTimeout(800);
};

const hueco = async (hora) => {
  const f = marco();
  const l = f.locator(`[title="Crear cita o bloqueo a las ${hora}"]`);
  await l.first().scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {});
  await l.first().click({ timeout: 5000, force: true });
  await pagina.waitForTimeout(900);
};
const pulsar = async (texto) => {
  await marco().getByRole('button', { name: texto, exact: false }).first().click({ timeout: 6000 });
  await pagina.waitForTimeout(900);
};
const texto = (t) => marco().getByText(t, { exact: false }).first();

const ESCENARIOS = {
  async terminada() {
    await agenda();
    await abrir('completada');
    await foto('inspector-terminada');
    for (const s of ['servicios', 'ficha', 'formula', 'pagos']) {
      await marco().locator(`[data-seccion="${s}"] > button`).click().catch(() => {});
    }
    await foto('inspector-secciones');
    await cerrar();
  },
  // De punta a punta, de verdad, en la demo: crear, confirmar, llegar, cobrar.
  async ciclo() {
    await agenda();
    await hueco('13:30');
    await foto('compositor-vacio');
    const f = marco();
    await f.locator('input[aria-label="Clienta"]').pressSequentially('elena', { delay: 15 });
    await pagina.waitForTimeout(300);
    await foto('compositor-clienta');
    await pagina.keyboard.press('Enter');
    await pagina.waitForTimeout(700);
    await foto('compositor-servicio');
    await f.locator('input[aria-label="Servicio"]').pressSequentially('corte', { delay: 15 });
    await pagina.waitForTimeout(300);
    await pagina.keyboard.press('Enter');
    await pagina.waitForTimeout(700);
    await foto('compositor-lleno');
    await pagina.keyboard.press('Enter');
    await pagina.waitForTimeout(2500);
    await foto('tras-crear');
    await abrir('pendiente');
    await foto('inspector-sin-confirmar');
    await pulsar('Confirmar');
    await foto('inspector-confirmada');
    await pulsar('Ha llegado');
    await foto('inspector-en-salon');
    await pulsar('Cobrar');
    await pagina.waitForTimeout(1200);
    await foto('inspector-cobro');
    await f.getByRole('button', { name: 'Confirmar cobro' }).click({ timeout: 5000 });
    await pagina.waitForTimeout(2500);
    await foto('inspector-cobrado-pantalla');
    await pulsar('Cerrar y continuar');
    await pagina.waitForTimeout(1500);
    await foto('inspector-cobrada');
    await cerrar();
  },
  async mover() {
    await agenda();
    await abrir('completada');
    await foto('mover-antes');
    await cerrar();
    await hueco('14:00');
    const f = marco();
    await f.locator('input[aria-label="Clienta"]').pressSequentially('lucia', { delay: 15 });
    await pagina.keyboard.press('Enter');
    await pagina.waitForTimeout(600);
    await f.locator('input[aria-label="Servicio"]').pressSequentially('lavado', { delay: 15 });
    await pagina.keyboard.press('Enter');
    await pagina.waitForTimeout(600);
    await pagina.keyboard.press('Enter');
    await pagina.waitForTimeout(2500);
    await abrir('pendiente');
    await pulsar('Mover');
    await foto('pagina-mover');
    await f.locator('input[type="time"]').fill('15:15');
    await pagina.waitForTimeout(300);
    await pulsar('Mover a las 15:15');
    await pagina.waitForTimeout(1500);
    await foto('movida');
    await pulsar('Cancelar');
    await foto('pagina-cancelar');
    await f.getByRole('button', { name: 'Cancelar cita' }).click();
    await pagina.waitForTimeout(2500);
    await foto('cancelada');
    await pulsar('Restaurar cita');
    await pagina.waitForTimeout(1500);
    await foto('restaurada');
    await pulsar('Cancelar');
    await f.getByRole('button', { name: 'Cancelar cita' }).click();
    await pagina.waitForTimeout(1500);
    await cerrar();
  },
  async bloqueo() {
    await agenda();
    await hueco('16:00');
    await marco().getByRole('tab', { name: 'Bloqueo' }).click();
    await pagina.waitForTimeout(400);
    await foto('bloqueo');
    await cerrar();
  },
};

for (const [nombre, fn] of Object.entries(ESCENARIOS)) {
  if (pedidos.length && !pedidos.includes(nombre)) continue;
  try {
    await fn();
  } catch (e) {
    console.log(`  FALLO ${nombre}: ${String(e.message).slice(0, 300)}`);
    await foto(`fallo-${nombre}`);
  }
}
if (errores.length) console.log(`Errores: ${[...new Set(errores)].slice(0, 8).join('\n  ')}`);
await navegador.close();
