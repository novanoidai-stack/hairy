#!/usr/bin/env node
// Capturas de la app sobre la demo compartida, sin navegador visible. Para comprobar con los ojos
// lo que tsc no ve, y para comparar el antes y el despues del rework.
//
//   node scripts/capturar-pantallas.mjs <carpeta> [puerto] [--movil] [--oscuro] [ruta ...]
//
// Sirve con `node scripts/serve-web.mjs` y `web/app` exportado. Sin rutas, hace todas. Con --oscuro
// el fichero se llama <ruta>-oscuro.png, para dejar el claro y el oscuro en la misma carpeta.

import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const args = process.argv.slice(2);
const movil = args.includes('--movil');
const oscuro = args.includes('--oscuro');
const posicionales = args.filter((a) => !a.startsWith('--'));
const carpeta = posicionales[0] ?? 'capturas';
const puerto = /^\d+$/.test(posicionales[1] ?? '') ? posicionales[1] : '8095';
const elegidas = posicionales.slice(/^\d+$/.test(posicionales[1] ?? '') ? 2 : 1);
const BASE = `http://localhost:${puerto}`;

const RUTAS = ['', 'citas', 'caja', 'mi-jornada', 'lista-espera', 'clientes', 'bandeja', 'campanas', 'presupuestos',
  'equipo', 'inventario', 'resenas', 'informes', 'ayuda', 'configuracion'];

mkdirSync(carpeta, { recursive: true });
const navegador = await chromium.launch();
const pagina = await navegador.newPage({
  viewport: movil ? { width: 390, height: 844 } : { width: 1440, height: 900 },
  deviceScaleFactor: movil ? 2 : 1,
  isMobile: movil,
  hasTouch: movil,
});

// Antes de cada documento, para que se pinte ya en su tema: como un usuario que lo eligio ayer.
if (oscuro) await pagina.addInitScript(() => localStorage.setItem('mecha:tema', 'dark'));

const errores = [];
pagina.on('pageerror', (e) => errores.push(e.message.slice(0, 160)));

await pagina.goto(`${BASE}/demo.html?share=1`, { waitUntil: 'domcontentloaded' });
await pagina.waitForTimeout(2500);
await pagina.getByRole('button', { name: 'Rechazar' }).first().click({ timeout: 3000 }).catch(() => {});
await pagina.waitForTimeout(5000);
// Fuera el marco de la demo: solo interesa la app.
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

for (const ruta of elegidas.length ? elegidas : RUTAS) {
  await marco().goto(`${BASE}/app/${ruta}?demo=1`, { waitUntil: 'domcontentloaded' }).catch(() => {});
  await pagina.waitForTimeout(4500);
  const nombre = (ruta || 'agenda').replaceAll('/', '-');
  await pagina.screenshot({ path: path.join(carpeta, `${nombre}${movil ? '-movil' : ''}${oscuro ? '-oscuro' : ''}.png`) });
  console.log(`  ${nombre}`);
}

if (errores.length) console.log(`Errores de pagina: ${[...new Set(errores)].slice(0, 5).join(' | ')}`);
await navegador.close();
