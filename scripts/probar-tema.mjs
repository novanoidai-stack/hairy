#!/usr/bin/env node
// Prueba de punta a punta del selector de tema, sobre la demo. Lo que un test de unidad no ve: que
// se pinte antes del bundle, que siga al sistema en vivo, que se imprima en claro y que las paginas
// publicas no se enteren.
//
//   node scripts/probar-tema.mjs <puerto>
import { chromium } from '@playwright/test';
import process from 'node:process';

const puerto = process.argv[2] ?? '8110';
const BASE = `http://localhost:${puerto}`;
const navegador = await chromium.launch();
let fallos = 0;
const ok = (cond, texto) => { console.log(`${cond ? 'bien ' : 'MAL  '} ${texto}`); if (!cond) fallos += 1; };

// La demo solo entra dentro de su marco: fuera, /app sin sesion se va a acceso.html.
const marco = (p) => p.frames().find((f) => f.url().includes('/app')) ?? p.mainFrame();
const tema = (p) => marco(p).evaluate(() => document.documentElement.getAttribute('data-tema'));
const fondo = (p) => marco(p).evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--m-fondo').trim());
const contexto = () => navegador.newContext({ viewport: { width: 1440, height: 900 } });
const app = async (p) => {
  await p.goto(`${BASE}/demo.html?share=1`, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(2500);
  await p.getByRole('button', { name: 'Rechazar' }).first().click({ timeout: 3000 }).catch(() => {});
  await p.waitForTimeout(3500);
  await marco(p).goto(`${BASE}/app/salon?demo=1`, { waitUntil: 'domcontentloaded' }).catch(() => {});
  await p.waitForTimeout(3500);
};

// Por defecto, claro: nadie ve un cambio sin pedirlo.
{
  const c = await contexto();
  const p = await c.newPage();
  await p.emulateMedia({ colorScheme: 'dark' });
  await app(p);
  ok((await marco(p).locator('.m-barra').count()) === 1, 'la app ha cargado');
  ok((await tema(p)) === null, 'sin elegir nada y con el sistema en oscuro, sigue en claro');
  await c.close();
}

// Antes de pintar: sin el bundle el tema ya esta puesto.
{
  const c = await contexto();
  await c.addInitScript(() => localStorage.setItem('mecha:tema', 'dark'));
  const p = await c.newPage();
  await p.route('**/_expo/static/js/**', (r) => r.abort());
  await p.goto(`${BASE}/app/salon`, { waitUntil: 'domcontentloaded' });
  ok((await p.evaluate(() => document.documentElement.getAttribute('data-tema'))) === 'oscuro', 'el atributo esta antes de que llegue el bundle');
  const splash = await p.evaluate(() => {
    const s = document.getElementById('mecha-splash');
    return s ? getComputedStyle(s).backgroundColor : null;
  });
  ok(splash === 'rgb(0, 0, 0)', `el splash sale en negro (${splash})`);
  const barra = await p.evaluate(() => document.querySelector('meta[name="theme-color"]')?.getAttribute('content'));
  ok(barra === '#000000', 'la barra del navegador en movil tambien');
  await c.close();
}

// Automatico: sigue al sistema, tambien en vivo.
{
  const c = await contexto();
  await c.addInitScript(() => { if (!localStorage.getItem('mecha:tema')) localStorage.setItem('mecha:tema', 'system'); });
  const p = await c.newPage();
  await p.emulateMedia({ colorScheme: 'dark' });
  await app(p);
  ok((await tema(p)) === 'oscuro', 'Automatico con el sistema en oscuro');
  await p.emulateMedia({ colorScheme: 'light' });
  await p.waitForTimeout(300);
  ok((await tema(p)) === null, 'cambia solo al pasar el sistema a claro');
  await p.emulateMedia({ colorScheme: 'dark' });
  await p.waitForTimeout(300);
  ok((await tema(p)) === 'oscuro', 'y vuelve');
  await c.close();
}

// El selector del menu de la persona, y que se recuerda.
{
  const c = await contexto();
  const p = await c.newPage();
  await app(p);
  await marco(p).locator('.m-barra-avatar').click();
  await marco(p).locator('.m-menu-tema [role="menuitemradio"]', { hasText: 'Oscuro' }).click();
  await p.waitForTimeout(200);
  ok((await tema(p)) === 'oscuro', 'el menu de la persona lo cambia al momento');
  ok(await marco(p).locator('.m-menu').isVisible(), 'y el menu sigue abierto');
  ok((await marco(p).evaluate(() => localStorage.getItem('mecha:tema'))) === 'dark', 'queda guardado en este dispositivo');
  const otra = await c.newPage();
  await app(otra);
  ok((await tema(otra)) === 'oscuro', 'una pestana nueva sale ya en oscuro');
  await marco(p).locator('.m-menu-tema [role="menuitemradio"]', { hasText: 'Claro' }).click();
  await otra.waitForTimeout(300);
  ok((await tema(otra)) === null, 'y la otra pestana abierta se entera del cambio');
  await marco(p).goto(`${BASE}/app/salon?demo=1`, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(3000);
  ok((await tema(p)) === null, 'al recargar sigue en claro');
  await c.close();
}

// El ajuste, en su sitio y encontrable.
{
  const c = await contexto();
  const p = await c.newPage();
  await app(p);
  await marco(p).goto(`${BASE}/app/configuracion?tab=cuenta&demo=1`, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(3500);
  const fila = marco(p).locator('[data-ajuste="tema"]');
  ok((await fila.count()) === 1, 'Ajustes, Tu cuenta tiene el ajuste de aspecto');
  await fila.getByRole('radio', { name: 'Oscuro' }).click().catch(async () => { await fila.getByText('Oscuro').click(); });
  await p.waitForTimeout(200);
  ok((await tema(p)) === 'oscuro', 'y cambia el tema');
  await c.close();
}

// Lo que no es la app de gestion no se entera.
{
  const c = await contexto();
  await c.addInitScript(() => localStorage.setItem('mecha:tema', 'dark'));
  const p = await c.newPage();
  await app(p);
  ok((await fondo(p)) === '#000', 'en pantalla, negro');
  await p.emulateMedia({ media: 'print' });
  ok((await fondo(p)) === '#fff', 'al imprimir, blanco');
  await p.emulateMedia({ media: 'screen' });
  for (const ruta of ['/', '/acceso.html', '/app/r/demo-salon', '/app/presupuesto/x']) {
    await p.goto(`${BASE}${ruta}`, { waitUntil: 'domcontentloaded' });
    await p.waitForTimeout(600);
    ok((await p.evaluate(() => document.documentElement.getAttribute('data-tema'))) === null, `${ruta} no lleva el tema`);
  }
  await c.close();
}

await navegador.close();
console.log(fallos ? `\n${fallos} fallos` : '\nTodo bien');
process.exitCode = fallos ? 1 : 0;
