#!/usr/bin/env node
// Prueba de Ajustes en el navegador, sobre la demo: lo que tsc y las capturas no ven.
//
//   node scripts/probar-ajustes.mjs <puerto> [--movil]
import { chromium } from '@playwright/test';
import process from 'node:process';

const movil = process.argv.includes('--movil');
const puerto = process.argv.slice(2).find((a) => /^\d+$/.test(a)) ?? '8106';
const BASE = `http://localhost:${puerto}`;
let fallos = 0;
const ok = (nombre, cumple, detalle = '') => {
  console.log(`${cumple ? 'ok  ' : 'FALLA'} ${nombre}${detalle ? `  (${detalle})` : ''}`);
  if (!cumple) fallos++;
};

const navegador = await chromium.launch();
const pagina = await navegador.newPage({ viewport: movil ? { width: 390, height: 844 } : { width: 1440, height: 900 }, isMobile: movil, hasTouch: movil });
const escrituras = [];
const errores = [];
pagina.on('pageerror', (e) => errores.push(e.message.slice(0, 160)));
pagina.on('request', (r) => {
  if (r.method() !== 'GET' && r.method() !== 'HEAD' && /negocio_config|negocio_portal|negocio_horarios/.test(r.url())) escrituras.push(`${r.method()} ${r.url().split('/rest/v1/')[1] ?? r.url()}`);
});
pagina.on('dialog', (d) => { errores.push(`dialogo nativo: ${d.message().slice(0, 80)}`); void d.dismiss(); });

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
const foto = (nombre) => pagina.screenshot({ path: `/tmp/capturas-ajustes/${nombre}${movil ? '-movil' : ''}.png` });
const ir = async (q) => {
  await marco().goto(`${BASE}/app/configuracion?demo=1${q}`, { waitUntil: 'domcontentloaded' });
  await marco().waitForSelector('.aj h1', { timeout: 15000 });
  await pagina.waitForTimeout(700);
};
const titulo = () => marco().locator('.aj h1').first().textContent();
const url = () => marco().url();

await ir('');
ok('la portada abre', (await titulo()) === 'Ajustes');
ok('seis grupos a la vista', (await marco().locator('.aj-fila.grande').count()) === 6);

await marco().getByText('Reservas y pagos', { exact: true }).click();
await pagina.waitForTimeout(500);
ok('un grupo abre su detalle', (await titulo()) === 'Reservas y pagos', url());
await marco().getByText('Portal de reservas', { exact: true }).click();
await pagina.waitForTimeout(800);
ok('una fila abre su seccion', (await titulo()) === 'Portal de reservas', url());
await marco().locator('.aj-atras').click();
await pagina.waitForTimeout(500);
ok('el enlace de atras sube un nivel', (await titulo()) === 'Reservas y pagos');
await marco().evaluate(() => window.history.back());
await pagina.waitForTimeout(800);
ok('el atras del navegador vuelve', (await titulo()) === 'Portal de reservas', await titulo());

await ir('');
const buscador = marco().getByLabel('Buscar en Ajustes');
await buscador.fill('quiero cobrar señal');
await pagina.waitForTimeout(250);
const primero = await marco().locator('.aj-fila .aj-fila-titulo').first().textContent();
ok('el buscador entiende la frase', /señal/i.test(primero ?? ''), primero);
await foto('buscador');
await buscador.press('Enter');
await marco().waitForSelector('.aj-foco', { timeout: 5000 }).catch(() => {});
ok('Intro lleva a la fila y la resalta', (await marco().locator('.aj-foco').count()) === 1, url());

await ir('');
await marco().getByLabel('Buscar en Ajustes').fill('no mandar mensajes de noche');
await pagina.waitForTimeout(250);
await marco().locator('.aj-fila').first().click();
await marco().waitForSelector('.aj-foco', { timeout: 5000 }).catch(() => {});
ok('otra frase llega a su fila', (await marco().locator('[data-ajuste="notifNoMolestar"].aj-foco').count()) === 1, url());

await ir('');
await marco().getByLabel('Buscar en Ajustes').fill('zzzzqq');
await pagina.waitForTimeout(250);
ok('sin resultados dice que hacer', (await marco().getByText('Escribir a Mecha').count()) === 1);

for (const [tab, h1] of [['horarios', 'Horario y festivos'], ['cuenta', 'Tus datos'], ['migracion_magica', 'Traer tus datos'], ['reserva', 'Portal de reservas'], ['servicios', 'Servicios']]) {
  await ir(`&tab=${tab}`);
  ok(`?tab=${tab} sigue llevando a su sitio`, (await titulo()) === h1);
}
await ir('&tab=no_existe');
ok('un tab desconocido cae en la portada', (await titulo()) === 'Ajustes');

await ir('&tab=servicios');
await marco().locator('.aj-fila').first().click();
await marco().waitForSelector('.aj-panel', { timeout: 5000 }).catch(() => {});
ok('un servicio abre el panel', (await marco().locator('.aj-panel').count()) === 1);
await pagina.waitForTimeout(400);
await foto('inspector');
// Las barras de la app lo tapaban y en movil no habia forma de guardar: tsc y las capturas de
// pantalla completa no lo ven. Se mira que lo que hay en ese punto sea de verdad el boton.
const pulsable = await marco().evaluate(() => {
  const b = [...document.querySelectorAll('.aj-panel-pie button')].at(-1);
  if (!b) return false;
  const r = b.getBoundingClientRect();
  const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return b === e || b.contains(e);
});
ok('el boton de guardar del panel se puede pulsar', pulsable);
const cabeza = await marco().evaluate(() => {
  const c = document.querySelector('.aj-panel-cabeza button');
  const r = c.getBoundingClientRect();
  const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return c === e || c.contains(e);
});
ok('la X del panel se puede pulsar', cabeza);
await pagina.keyboard.press('Escape');
await pagina.waitForTimeout(300);
ok('Esc cierra el panel', (await marco().locator('.aj-panel').count()) === 0);

// El buscador abre un servicio concreto, no solo la seccion.
await ir('');
await marco().getByLabel('Buscar en Ajustes').fill('precio del balayage');
await pagina.waitForTimeout(300);
await foto('buscador-dato');
await marco().getByLabel('Buscar en Ajustes').press('Enter');
await marco().waitForSelector('.aj-panel', { timeout: 6000 }).catch(() => {});
ok('buscar un servicio lo abre', /balayage/i.test((await marco().locator('.aj-panel h2').textContent().catch(() => '')) ?? ''));
// Con mas de una fase ya viene abierto: pulsar lo cerraria.
if ((await marco().locator('.aj-fase').count()) === 0) await marco().getByText('Fases y reposo').click().catch(() => {});
await pagina.waitForTimeout(300);
await foto('fases');
ok('el editor de fases esta a la vista', (await marco().locator('.aj-fase').count()) >= 1, `${await marco().locator('.aj-fase').count()} fases`);
await marco().getByRole('button', { name: 'Añadir fase' }).click();
await pagina.waitForTimeout(150);
await foto('fases-tocadas');
await pagina.keyboard.press('Escape');
await pagina.waitForTimeout(300);

// Esc sube un nivel.
await ir('&tab=comisiones');
await marco().locator('.aj h1').first().click();
await pagina.keyboard.press('Escape');
await pagina.waitForTimeout(400);
ok('Esc sube de la seccion al grupo', (await titulo()) === 'Equipo y accesos', await titulo());
await pagina.keyboard.press('Escape');
await pagina.waitForTimeout(400);
ok('Esc sube del grupo a la portada', (await titulo()) === 'Ajustes', await titulo());

// Las plantillas se leen aunque esten guardadas de otra forma.
await ir('&tab=plantillas');
ok('las formulas ensenan su contenido', (await marco().getByText('Igora Royal + Blondme', { exact: false }).count()) >= 1);
ok('las notas sueltas tienen nombre', (await marco().getByText('Prefiere secado sin plancha.').count()) >= 1);

// Desde dentro de una seccion, volver a Ajustes por el menu tiene que llevar a la portada.
await ir('&tab=reservas_pagos');
await marco().getByText('Portal de reservas', { exact: true }).click();
await pagina.waitForTimeout(600);
if (movil) {
  await marco().getByText('Más', { exact: true }).click().catch(() => {});
} else {
  await marco().getByLabel('Tu cuenta').click();
}
await pagina.waitForTimeout(300);
await marco().getByText('Ajustes', { exact: true }).last().click().catch(() => {});
await pagina.waitForTimeout(900);
ok('Ajustes en el menu vuelve a la portada', (await titulo()) === 'Ajustes', await titulo());
ok('la url sigue siendo de la demo', /demo=1/.test(url()) || !/tab=/.test(url()), url());

// El recorrido de la demo manda por eventos, con los id de siempre.
await ir('');
for (const [accion, h1] of [['config-politicas', 'Señal y fianza'], ['config-cuenta', 'Plan'], ['config-migracion_magica', 'Traer tus datos']]) {
  await marco().evaluate((a) => window.dispatchEvent(new CustomEvent('mecha-demo', { detail: { action: a } })), accion);
  await pagina.waitForTimeout(700);
  ok(`el recorrido abre ${accion}`, (await titulo()) === h1, await titulo());
}
await marco().evaluate(() => window.dispatchEvent(new CustomEvent('mecha-demo', { detail: { action: 'cerrar' } })));

await ir('&tab=notificaciones');
escrituras.length = 0;
await marco().locator('[data-ajuste="notifResenaActiva"] [role="switch"]').click();
await pagina.waitForTimeout(1200);
ok('en la demo no se escribe nada', escrituras.length === 0, escrituras.join(', '));
ok('y se dice', (await marco().getByText('En la demo no se guarda').count()) === 1);

await ir('&tab=jornada');
await marco().locator('[data-ajuste="control_horario_bloquear"] [role="switch"]').click();
await pagina.waitForTimeout(300);
ok('lo peligroso pide confirmar', (await marco().locator('.aj-dialogo').count()) === 1);
await foto('confirmar');
await marco().getByRole('button', { name: 'Cancelar' }).click();
await pagina.waitForTimeout(200);
ok('y cancelar lo deja como estaba', (await marco().locator('[data-ajuste="control_horario_bloquear"] [role="switch"]').getAttribute('aria-checked')) === 'false');

ok('sin errores de pagina ni dialogos nativos', errores.length === 0, [...new Set(errores)].slice(0, 3).join(' | '));
await navegador.close();
console.log(fallos ? `\n${fallos} fallos` : '\nTodo bien');
process.exit(fallos ? 1 : 0);
