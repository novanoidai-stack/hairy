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

const hueco = async (hora, columna = 0) => {
  const f = marco();
  const l = f.locator(`[title="Crear cita o bloqueo a las ${hora}"]`).nth(columna);
  await l.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {});
  await l.click({ timeout: 5000, force: true });
  await pagina.waitForTimeout(900);
};
const pulsar = async (texto) => {
  await marco().getByRole('button', { name: texto, exact: false }).first().click({ timeout: 6000 });
  await pagina.waitForTimeout(900);
};
/** Lo que ve la persona arriba del inspector, para leerlo sin abrir la captura. */
const resumen = async (nombre) => {
  const t = await marco().locator('.ci-panel, .ci-hoja').first().innerText().catch(() => '');
  console.log(`    ${nombre}: ${t.split('\n').filter(Boolean).slice(0, 11).join(' | ').slice(0, 300)}`);
};

/** El cron cierra las citas ya pasadas: la pendiente se crea justo antes de usarla. */
const crearPendiente = async (hora, clienta = 'elena', servicio = 'corte', columna = 0) => {
  const f = marco();
  await hueco(hora, columna);
  await f.locator('input[aria-label="Clienta"]').pressSequentially(clienta, { delay: 15 });
  await pagina.keyboard.press('Enter');
  await pagina.waitForTimeout(500);
  await f.locator('input[aria-label="Servicio"]').pressSequentially(servicio, { delay: 15 });
  await pagina.keyboard.press('Enter');
  await pagina.waitForTimeout(500);
  await pagina.keyboard.press('Enter');
  await pagina.waitForTimeout(2200);
};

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
    await hueco(process.env.HORA_CICLO ?? '17:00');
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
    await hueco('15:30');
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
    await f.locator('input[type="time"]').fill('16:45');
    await pagina.waitForTimeout(300);
    await pulsar('Mover a las 16:45');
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
  // Lo que la demo no tiene se simula en la respuesta: nada de esto se escribe.
  async senal() {
    const casos = {
      'reserva-entrante': (c) => ({ ...c, canal: 'web' }),
      'senal-pendiente': (c) => ({ ...c, canal: 'web', deposito_requerido: true, deposito_importe: 20, senal_enviada: true }),
      'senal-pagada': (c) => ({ ...c, deposito_requerido: true, deposito_pagado: true, deposito_importe: 20, pagos: [{ tipo: 'senal', estado: 'pagado', importe_cents: 2000 }] }),
      'fianza-retenida': (c) => ({ ...c, deposito_requerido: true, deposito_importe: 20, pagos: [{ id: 'h1', tipo: 'senal', estado: 'retenido', importe_cents: 2000 }] }),
    };
    await agenda();
    await crearPendiente('10:15');
    for (const [nombre, fn] of Object.entries(casos)) {
      await pagina.context().route(/rest\/v1\/citas\?.*deposito_requerido/, async (route) => {
        const r = await route.fetch();
        const j = await r.json();
        await route.fulfill({ response: r, json: j.map(fn) });
      });
      await agenda();
      await abrir('pendiente');
      await marco().locator('[data-seccion="pagos"] > button[aria-expanded="false"]').click().catch(() => {});
      await pagina.waitForTimeout(500);
      await resumen(nombre);
      await foto(`estado-${nombre}`);
      await pagina.context().unroute(/rest\/v1\/citas\?.*deposito_requerido/);
    }
  },
  async grupo() {
    await agenda();
    await crearPendiente('16:30', 'hugo');
    await crearPendiente('16:30', 'marcos', 'corte', 1);
    await pagina.context().route(/rest\/v1\/citas\?.*cita_fases/, async (route) => {
      if (/deposito_requerido/.test(route.request().url())) return route.continue();
      const r = await route.fetch();
      const j = await r.json();
      let n = 0;
      await route.fulfill({
        response: r,
        json: j.map((c) => (c.estado === 'pendiente' && n < 2 ? { ...c, grupo_id: '00000000-0000-4000-8000-000000000001', orden_en_grupo: n++ } : c)),
      });
    });
    await agenda();
    await abrir('pendiente');
    await marco().locator('[data-seccion="servicios"] > button[aria-expanded="false"]').click().catch(() => {});
    await pagina.waitForTimeout(500);
    await resumen('grupo');
    await foto('estado-grupo');
    await pagina.context().unroute(/rest\/v1\/citas\?.*cita_fases/);
  },
  async solape() {
    for (const modo of ['nunca', 'reposo', 'siempre', null]) {
      await pagina.context().route(/rest\/v1\/negocio_config/, async (route) => {
        const r = await route.fetch();
        const j = await r.json();
        const fila = Array.isArray(j) ? j[0] : j;
        const config = { ...(fila?.config ?? {}) };
        if (modo) config.solapamiento = modo;
        else delete config.solapamiento;
        await route.fulfill({ response: r, json: Array.isArray(j) ? [{ ...fila, config }] : { ...fila, config } });
      });
      await agenda();
      await hueco('17:30');
      const f = marco();
      await f.locator('input[aria-label="Clienta"]').pressSequentially('sara', { delay: 15 });
      await pagina.keyboard.press('Enter');
      await pagina.waitForTimeout(500);
      await f.locator('input[aria-label="Servicio"]').pressSequentially('lavado', { delay: 15 });
      await pagina.keyboard.press('Enter');
      await pagina.waitForTimeout(500);
      await f.locator('[data-zona="hora"]').click();
      await pagina.waitForTimeout(300);
      // Encima de la cita de las 18:00, y dentro de su reposo.
      await f.locator('input[aria-label="Hora"]').fill('18:00');
      await pagina.waitForTimeout(400);
      const encima = await f.locator('.ci-compositor, .ci-hoja').first().innerText();
      await foto(`solape-${modo ?? 'sin-clave'}-encima`);
      await f.locator('input[aria-label="Hora"]').fill('18:50');
      await pagina.waitForTimeout(400);
      const enReposo = await f.locator('.ci-compositor, .ci-hoja').first().innerText();
      const linea = (t) => t.split('\n').filter((x) => /otra clienta|reposo|Crear cita|Libre a/.test(x)).join(' | ');
      console.log(`    ${modo ?? 'sin clave'} encima: ${linea(encima)}`);
      console.log(`    ${modo ?? 'sin clave'} reposo: ${linea(enReposo)}`);
      await pagina.context().unroute(/rest\/v1\/negocio_config/);
      await cerrar();
    }
  },
  async reales() {
    await agenda();
    // Sin clienta y encadenada, creadas de verdad.
    await hueco('11:00');
    const f = marco();
    await f.getByRole('option', { name: 'Sin clienta' }).click({ timeout: 6000 });
    await pagina.waitForTimeout(400);
    await f.locator('input[aria-label="Servicio"]').pressSequentially('barba', { delay: 15 });
    await pagina.keyboard.press('Enter');
    await pagina.waitForTimeout(500);
    await foto('compositor-sin-clienta');
    await pagina.keyboard.press('Enter');
    await pagina.waitForTimeout(2200);
    await hueco('11:30');
    await f.locator('input[aria-label="Clienta"]').pressSequentially('hugo', { delay: 15 });
    await pagina.keyboard.press('Enter');
    await pagina.waitForTimeout(500);
    await f.locator('input[aria-label="Servicio"]').pressSequentially('corte', { delay: 15 });
    await pagina.keyboard.press('Enter');
    await pagina.waitForTimeout(500);
    await pulsar('Más opciones');
    await pulsar('Encadenar otro servicio');
    await f.locator('input[aria-label="Servicio"]').pressSequentially('barba', { delay: 15 });
    await pagina.keyboard.press('Enter');
    await pagina.waitForTimeout(500);
    await foto('compositor-cadena');
    await pagina.keyboard.press('Enter');
    await pagina.waitForTimeout(2500);
    await f.locator('[data-mecha-encadenada="si"]').first().click();
    await pagina.waitForTimeout(1200);
    await f.locator('[data-seccion="servicios"] > button[aria-expanded="false"]').click().catch(() => {});
    await pagina.waitForTimeout(400);
    await resumen('encadenada');
    await foto('estado-encadenada');
    await cerrar();
    // No vino: siempre con el toque de una persona y un paso de confirmacion.
    await abrir('completada');
    await pulsar('No vino');
    await foto('pagina-no-vino');
    await pulsar('Marcar que no vino');
    await pagina.waitForTimeout(1500);
    await resumen('no-vino');
    await foto('estado-no-vino');
    await cerrar();
  },
  async alergias() {
    await agenda();
    const f = marco();
    const carmen = f.locator('[data-mecha-cita]').filter({ hasText: 'Carmen Ruiz' }).first();
    await carmen.scrollIntoViewIfNeeded().catch(() => {});
    await carmen.click({ timeout: 5000 });
    await pagina.waitForTimeout(1200);
    await f.locator('[data-seccion="servicios"] > button[aria-expanded="false"]').click().catch(() => {});
    await pagina.waitForTimeout(500);
    await resumen('alergias-fases');
    await foto('estado-alergias-fases');
    await cerrar();
  },
  // Cada seccion abierta, sobre la cita mas completa de la demo.
  async secciones() {
    await agenda();
    const f = marco();
    // Lo que se ofrece depende de la hora: CITA_SECCIONES elige una cita que aun no haya empezado.
    const carmen = f.locator('[data-mecha-cita]').filter({ hasText: process.env.CITA_SECCIONES ?? 'Carmen Ruiz' }).first();
    await carmen.scrollIntoViewIfNeeded().catch(() => {});
    await carmen.click({ timeout: 5000 });
    await pagina.waitForTimeout(1200);
    for (const s of ['servicios', 'notas', 'ficha', 'formula', 'productos', 'pagos', 'historial']) {
      const boton = f.locator(`[data-seccion="${s}"] > button`);
      await boton.click();
      await pagina.waitForTimeout(700);
      await boton.scrollIntoViewIfNeeded().catch(() => {});
      await foto(`seccion-${s}`);
      await boton.click();
      await pagina.waitForTimeout(200);
    }
    await pulsar('Retraso');
    await pagina.waitForTimeout(300);
    await f.getByRole('button', { name: '15 min' }).click();
    await pagina.waitForTimeout(500);
    await foto('pagina-retraso');
    await f.locator('[aria-label="Volver"]').click();
    await pagina.waitForTimeout(300);
    await f.locator('[aria-label="Más acciones"]').click();
    await pagina.waitForTimeout(300);
    await foto('menu-mas');
    await f.getByRole('menuitem', { name: 'Añadir servicio' }).click();
    await pagina.waitForTimeout(500);
    await foto('pagina-anadir');
    await cerrar();
  },
  async reposo() {
    await agenda();
    const f = marco();
    const gap = f.locator('[data-mecha-reposo-gap]').first();
    await gap.scrollIntoViewIfNeeded().catch(() => {});
    await gap.click({ timeout: 5000, force: true });
    await pagina.waitForTimeout(1200);
    await foto('compositor-reposo');
    await f.locator('input[aria-label="Clienta"]').pressSequentially('elena', { delay: 15 });
    await pagina.keyboard.press('Enter');
    await pagina.waitForTimeout(700);
    await foto('compositor-reposo-servicios');
    await f.locator('input[aria-label="Servicio"]').pressSequentially('lavado', { delay: 15 });
    await pagina.keyboard.press('Enter');
    await pagina.waitForTimeout(700);
    await foto('compositor-reposo-listo');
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
