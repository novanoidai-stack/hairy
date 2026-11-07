#!/usr/bin/env node
// Prueba de punta a punta de "Busca o pide algo" sobre la demo compartida, con capturas.
//
//   node scripts/probar-busca-pide.mjs <carpeta> [puerto] [--movil]
//
// Sirve con `node scripts/serve-web.mjs` y `web/app` exportado. Sale con error si algo no cumple.
//
// No gasta tokens ni escribe: el asistente responde con datos fijos y la demo simula las escrituras.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const args = process.argv.slice(2);
const movil = args.includes('--movil');
const posicionales = args.filter((a) => !a.startsWith('--'));
const carpeta = posicionales[0] ?? 'capturas-busca-pide';
const puerto = posicionales[1] ?? '8095';
const BASE = `http://localhost:${puerto}`;
const SUFIJO = movil ? '-390' : '-1440';
const ENTRADA = '.m-bp-entrada input[role=combobox]';
// Lo que tarda de verdad el navegador en pintar: el presupuesto del encargo.
const PRESUPUESTO_MS = 100;

mkdirSync(carpeta, { recursive: true });
const fallos = [];
const ok = (cond, texto, detalle = '') => {
  console.log(`  ${cond ? 'bien ' : 'FALLO'} ${texto}${detalle ? `: ${detalle}` : ''}`);
  if (!cond) fallos.push(texto);
};

const navegador = await chromium.launch();
const pagina = await navegador.newPage({
  viewport: movil ? { width: 390, height: 844 } : { width: 1440, height: 900 },
  deviceScaleFactor: movil ? 2 : 1,
  isMobile: movil,
  hasTouch: movil,
});
pagina.setDefaultTimeout(9000);
const errores = [];
pagina.on('pageerror', (e) => errores.push(e.message.slice(0, 200)));

const responder = (ruta, status, cuerpo) => ruta.fulfill({
  status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(cuerpo),
});
let modoFallo = null;
await pagina.route('**/functions/v1/chispa-tts', (r) => responder(r, 501, { error: 'tts_no_configurado' }));
await pagina.route('**/functions/v1/agenda-asistente', (ruta) => {
  if (modoFallo === 402) return responder(ruta, 402, { error: 'addon', codigo: 'addon_ia_insuficiente' });
  if (modoFallo === 429) return responder(ruta, 429, { error: 'limite' });
  const pregunta = String(ruta.request().postDataJSON()?.mensajes?.at(-1)?.content ?? '');
  const bloques = /semana/.test(pregunta)
    ? [
        { tipo: 'texto', texto: 'Soy Chispa. **Vas +12 %** en ingresos frente a la semana pasada.' },
        { tipo: 'comparativa', titulo: 'Ingresos', unidad: 'eur', actual: { label: 'Esta semana', valor: 3250 }, anterior: { label: 'Anterior', valor: 2902 } },
        { tipo: 'grafica', titulo: 'Caja de los últimos 7 días', unidad: 'eur', serie: [320, 410, 380, 520, 470, 610, 540].map((valor, i) => ({ fecha: `2026-11-0${i + 1}`, valor })) },
        { tipo: 'enlace', ruta: '/(tabs)/informes', label: 'Ver números' },
      ]
    : [
        { tipo: 'texto', texto: 'Tienes **3 citas** sin confirmar mañana.' },
        { tipo: 'accion', accion: { tipo: 'confirmar_citas', negocio_id: 'demo_salon_001', resumen: 'Confirmar 3 citas del 2026-11-07', citas: [{ id: '1', label: 'Elena Martínez · 10:00' }, { id: '2', label: 'Pablo Navarro · 11:30' }, { id: '3', label: 'Sara Domínguez · 16:00' }] } },
      ];
  return responder(ruta, 200, { bloques, texto: '' });
});

await pagina.goto(`${BASE}/demo.html?share=1`, { waitUntil: 'domcontentloaded' });
await pagina.waitForTimeout(2500);
await pagina.getByText('Prefiero explorar por libre').click({ timeout: 8000 }).catch(() => {});
await pagina.getByRole('button', { name: 'Rechazar' }).first().click({ timeout: 3000 }).catch(() => {});
await pagina.waitForTimeout(3000);
await pagina.evaluate(() => {
  const f = document.getElementById('appFrame');
  for (let e = f; e && e !== document.body; e = e.parentElement) {
    for (const h of e.parentElement.children) if (h !== e) h.style.display = 'none';
    e.style.transform = 'none';
    e.style.position = 'static';
  }
  f.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:99999;border:0;background:#fff';
});
const marco = () => pagina.frames().find((f) => f.url().includes('/app')) ?? pagina.mainFrame();
const ir = async (ruta) => {
  await marco().goto(`${BASE}/app/${ruta}${ruta.includes('?') ? '&' : '?'}demo=1`, { waitUntil: 'domcontentloaded' }).catch(() => {});
  await marco().locator(movil ? '[aria-label="Busca o pide algo"]' : '.m-barra-busca').first().waitFor({ timeout: 25000 });
};
const captura = (nombre) => pagina.screenshot({ path: path.join(carpeta, `${nombre}${SUFIJO}.png`) });

const abrir = async () => {
  const f = marco();
  const boton = f.locator(movil ? '[aria-label="Busca o pide algo"]' : '.m-barra-busca').first();
  for (let i = 0; i < 20; i += 1) {
    await boton.click({ timeout: 3000 }).catch(() => {});
    await pagina.waitForTimeout(350);
    if (await f.locator(ENTRADA).count()) return;
  }
  throw new Error('la ventana no se abre');
};
const entrada = () => marco().locator(ENTRADA);
const titulos = () => marco().locator('.m-bp-fila .m-bp-titulo').allInnerTexts();
const elegida = () => marco().locator('.m-bp-fila[aria-selected="true"] .m-bp-titulo').innerText();
const escribir = async (t) => { await entrada().fill(t); await pagina.waitForTimeout(100); };
const pedir = async (t) => { await escribir(t); await entrada().press('Enter'); await pagina.waitForTimeout(900); return marco().locator('.m-bp-turno').last().innerText(); };

console.log(`\n"Busca o pide algo" en ${movil ? '390' : '1440'} de ancho`);
await ir('');

console.log('\nAbrir y ver lo util de ahora');
await abrir();
await pagina.waitForTimeout(1500);
const inicio = await titulos();
ok(inicio.some((t) => t.includes(' · ')), 'sin escribir enseña la siguiente cita');
ok(inicio.some((t) => /cobros? pendientes?/.test(t)), 'sin escribir enseña los cobros pendientes');
ok(['Nueva cita', 'Bloquear', 'Cobrar', 'Añadir clienta'].every((a) => inicio.includes(a)), 'las acciones directas estan a mano');
await captura('1-ahora');

console.log('\nBusqueda');
const medidas = await marco().evaluate(async (selector) => {
  const inp = document.querySelector(selector);
  const fijar = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  const resultado = [];
  for (const q of ['el', 'ele', 'elena', 'ma', 'mar', 'corte', '600', '611 000', 'señal', 'zzz']) {
    const t0 = performance.now();
    fijar.call(inp, q);
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    resultado.push([q, Math.round((performance.now() - t0) * 10) / 10]);
  }
  fijar.call(inp, '');
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  return resultado;
}, ENTRADA);
const peor = Math.max(...medidas.map((m) => m[1]));
ok(peor < PRESUPUESTO_MS, `de la tecla a pintar en menos de ${PRESUPUESTO_MS} ms`, `peor ${peor} ms ${JSON.stringify(medidas)}`);

await entrada().pressSequentially('ele', { delay: 25 });
await pagina.waitForTimeout(200);
ok((await elegida()) === 'Elena Martínez', 'el nombre sale primero y seleccionado');
await captura('2-busqueda');
for (const q of ['600 111 222', '600111222', '+34 600 111', '0034600111222', '111 222']) {
  await escribir(q);
  ok((await titulos())[0] === 'Elena Martínez', `telefono "${q}"`);
}
await captura('3-telefono');
await escribir('señal');
ok((await titulos()).some((t) => /señal/i.test(t)), 'los ajustes se encuentran', (await titulos()).slice(0, 3).join(' | '));
await escribir('cob');
ok((await elegida()) === 'Cobrar', 'con tres letras gana la accion');
await escribir('ir a caja');
ok((await elegida()) === 'Caja', 'ir a caja');
await escribir('cobrar a elena');
ok((await elegida()).startsWith('Cobrar a Elena'), 'cobrar a una clienta');
await captura('4-cobrar-a');
await escribir('mañana');
ok((await elegida()) === 'Ver mañana en la agenda', 'un dia salta a la agenda');
await escribir('Zoe Inventada');
ok((await elegida()) === 'Añadir a Zoe Inventada', 'quien no existe se ofrece para darla de alta');
await captura('5-alta-ofrecida');

console.log('\nTeclado');
await escribir('ele');
await entrada().press('ArrowDown');
await entrada().press('ArrowDown');
const trasBajar = await elegida();
await entrada().press('ArrowUp');
ok(trasBajar !== (await elegida()), 'las flechas mueven la seleccion');
const activa = await entrada().getAttribute('aria-activedescendant');
ok(!!activa && (await marco().locator(`[id="${activa}"]`).getAttribute('aria-selected')) === 'true', 'aria-activedescendant apunta a la fila elegida');
ok((await entrada().getAttribute('role')) === 'combobox', 'es un combobox');
await escribir('elena');
await entrada().press('Enter');
await pagina.waitForTimeout(1200);
ok(marco().url().includes('clienteId='), 'Intro abre la ficha');
await abrir();
await pagina.keyboard.press('Escape');
await pagina.waitForTimeout(200);
ok((await marco().locator('.m-bp').count()) === 0, 'Esc cierra');

console.log('\nAcciones directas');
await ir('caja');
await abrir();
await escribir('nueva cita');
await entrada().press('Enter');
await marco().getByText('Reservar cita').first().waitFor({ timeout: 12000 }).then(() => ok(true, 'Nueva cita lleva a la agenda y abre el alta')).catch(() => ok(false, 'Nueva cita lleva a la agenda y abre el alta'));
await captura('6-nueva-cita');
await ir('');
await abrir();
await escribir('bloquear');
await entrada().press('Enter');
await pagina.waitForTimeout(400);
const manana = new Date(Date.now() + 86400000);
const dia = `${manana.getFullYear()}-${String(manana.getMonth() + 1).padStart(2, '0')}-${String(manana.getDate()).padStart(2, '0')}`;
const formulario = () => marco().locator('.m-bp form').last();
ok(await marco().evaluate(() => document.activeElement?.type === 'time'), 'el foco va al primer campo que falta');
await captura('7-bloquear');
await formulario().locator('input[type=date]').fill(dia);
await formulario().locator('input[type=time]').nth(0).fill('10:00');
await formulario().locator('input[type=time]').nth(1).fill('12:00');
await formulario().locator('button[type=submit]').click();
await pagina.waitForTimeout(500);
const boton = await marco().locator('.m-boton.principal').last().innerText();
ok(/^Bloquear a .+ mañana de 10:00 a 12:00$/.test(boton), 'el boton dice que va a pasar', boton);
await captura('8-bloquear-propuesta');
await marco().locator('.m-boton.principal').last().click();
await pagina.waitForTimeout(400);
ok((await marco().locator('.m-bp-turno').last().innerText()).includes('demostración'), 'la demo no escribe de verdad');
await escribir('añadir clienta');
await entrada().press('Enter');
await pagina.waitForTimeout(400);
await formulario().locator('input[type=text]').fill('Prueba');
await formulario().locator('input[type=tel]').fill('600 111 222');
await formulario().locator('button[type=submit]').click();
await pagina.waitForTimeout(400);
ok((await marco().locator('.m-bp-turno').last().innerText()).includes('Elena Martínez'), 'un telefono repetido se avisa');
await captura('9-alta-repetida');
await pagina.keyboard.press('Escape');

console.log('\nFrases');
await abrir();
await escribir('¿cuánto llevo esta semana?');
ok((await marco().locator('.m-bp-fila').first().locator('.m-bp-detalle').innerText()) === 'Pedírselo a Mecha', 'una frase se ofrece al asistente');
await captura('10-frase');
const respuesta = await pedir('¿cuánto llevo esta semana?');
ok(respuesta.includes('Soy Mecha') && !respuesta.includes('Chispa'), 'en pantalla no aparece Chispa');
ok(respuesta.includes('3.250,00 €'), 'las cifras se leen bien');
await captura('11-respuesta');
await pedir('confirma las de mañana');
ok((await marco().locator('.m-boton.principal').last().innerText()) === 'Confirmar 3 citas', 'la confirmacion dice cuantas');
await captura('12-confirmar');
const bloqueo = await pedir('Bloquea mañana de 10 a 12');
ok(bloqueo.includes('¿A quién'), 'sin decir a quien, se pregunta');
await captura('13-a-quien');
const mover = await pedir('Mueve a Elena a las 7');
ok(/Mover a Elena Martínez|otra cita/.test(mover), 'mover se entiende sin asistente', mover.replace(/\n+/g, ' | ').slice(0, 120));
await captura('14-mover');

console.log('\nCuando algo falla');
modoFallo = 402;
ok((await pedir('¿qué tal hoy?')).includes('Plan'), 'sin el addon dice donde se activa');
modoFallo = 429;
ok((await pedir('¿y ayer?')).includes('límite'), 'al pasar el limite dice que esperar');
modoFallo = null;
await escribir('');
await marco().locator('.m-bp-pie button', { hasText: 'Empezar de nuevo' }).click();
await pagina.waitForTimeout(200);
ok((await marco().locator('.m-bp-turno').count()) === 0, 'se puede empezar de nuevo');

ok(errores.length === 0, 'sin errores en la pagina', errores.join(' | '));
await navegador.close();
console.log(fallos.length ? `\n${fallos.length} fallo(s).` : '\nTodo bien.');
process.exit(fallos.length ? 1 : 0);
