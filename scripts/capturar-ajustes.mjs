#!/usr/bin/env node
// Capturas de Ajustes sobre la demo: portada, grupos y secciones, a altura completa.
//
//   node scripts/capturar-ajustes.mjs <carpeta> <puerto> [--movil] [tab ...]
//
// Avisa de errores de pagina y de scroll horizontal, que es lo primero que se rompe en movil.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const args = process.argv.slice(2);
const movil = args.includes('--movil');
const [carpeta = 'capturas', puerto = '8106', ...elegidas] = args.filter((a) => !a.startsWith('--'));
const BASE = `http://localhost:${puerto}`;
const ANCHO = movil ? 390 : 1440;
const ALTO = movil ? 844 : 900;

const TABS = ['', 'salon', 'agenda_servicios', 'reservas_pagos', 'mensajes', 'equipo_accesos', 'tu_cuenta',
  'general', 'horarios', 'recursos', 'servicios', 'agenda', 'plantillas', 'presupuestos', 'migracion_magica', 'asistente',
  'reserva', 'directorio', 'politicas', 'pagos', 'fiscal', 'notificaciones', 'lista_espera', 'resenas', 'recompensas',
  'accesos', 'comisiones', 'jornada', 'cuenta', 'plan', 'referidos', 'privacidad', 'soporte'];

mkdirSync(carpeta, { recursive: true });
const navegador = await chromium.launch();
const pagina = await navegador.newPage({
  viewport: { width: ANCHO, height: ALTO }, deviceScaleFactor: movil ? 2 : 1, isMobile: movil, hasTouch: movil,
});
const errores = [];
pagina.on('pageerror', (e) => errores.push(e.message.slice(0, 200)));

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

for (const tab of elegidas.length ? elegidas : TABS) {
  await pagina.setViewportSize({ width: ANCHO, height: ALTO });
  const ruta = tab ? `configuracion?tab=${tab}&demo=1` : 'configuracion?demo=1';
  await marco().goto(`${BASE}/app/${ruta}`, { waitUntil: 'domcontentloaded' }).catch(() => {});
  await marco().waitForSelector('.aj h1', { timeout: 15000 }).catch(() => {});
  await pagina.waitForTimeout(1800);
  const medida = await marco().evaluate(() => {
    const m = document.querySelector('.aj-marco');
    const doc = document.documentElement;
    return {
      alto: m ? m.scrollHeight : 0,
      desborda: m ? m.scrollWidth - m.clientWidth : -1,
      pagina: doc.scrollWidth - doc.clientWidth,
      titulo: document.querySelector('.aj h1')?.textContent ?? '(sin h1)',
    };
  }).catch(() => ({ alto: 0, desborda: -1, pagina: 0, titulo: '(error)' }));
  await pagina.setViewportSize({ width: ANCHO, height: Math.min(Math.max(medida.alto + 140, ALTO), 3000) });
  await pagina.waitForTimeout(250);
  const nombre = tab || 'portada';
  await pagina.screenshot({ path: path.join(carpeta, `${nombre}${movil ? '-movil' : ''}.png`) });
  const aviso = medida.desborda > 0 || medida.pagina > 0 ? ` DESBORDA ${medida.desborda}/${medida.pagina}` : '';
  console.log(`${nombre.padEnd(18)} ${medida.titulo}${aviso}`);
}
if (errores.length) console.log(`Errores de pagina: ${[...new Set(errores)].slice(0, 6).join(' | ')}`);
await navegador.close();
