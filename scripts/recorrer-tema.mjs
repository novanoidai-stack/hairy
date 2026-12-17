#!/usr/bin/env node
// Recorre la app de gestion sobre la demo, pantalla a pantalla y abriendo lo que se abre, para
// mirarla con los ojos y para medir el contraste. Lo que tsc no ve: un texto que se queda en 3:1
// sobre un gris concreto, o una hoja que nadie abrio al cambiar un token.
//
//   node scripts/recorrer-tema.mjs <carpeta> <puerto> [--claro] [--movil] [--sin-fotos] [--solo=patron]
//
// Por defecto en oscuro. Guarda <escena>[-movil]-<tema>.png y al final lista por escena el texto que
// no llega a AA: 4,5:1, o 3:1 en grande. Compone los fondos con transparencia hacia arriba y la
// opacidad del elemento. Lo que va sobre una imagen o un degradado se salta, y lo deshabilitado
// tambien: AA no aplica. Solo lee: no guarda nada en la demo.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const args = process.argv.slice(2);
const claro = args.includes('--claro');
const movil = args.includes('--movil');
const sinFotos = args.includes('--sin-fotos');
const solo = args.find((a) => a.startsWith('--solo='))?.slice(7);
const [carpeta = '/tmp/capturas-tema', puerto = '8110'] = args.filter((a) => !a.startsWith('--'));
const BASE = `http://localhost:${puerto}`;
const TEMA = claro ? 'claro' : 'oscuro';

// [nombre, ruta, ...pasos]. Un paso es un selector CSS, «texto» para pulsar por lo que pone, o una
// funcion. Pestanas y hojas salen de aqui: anadir una pantalla es anadir una linea.
const t = (texto) => ({ texto });
const ev = (nombre) => ({ evento: nombre });
const segun = (escritorio, enMovil) => (movil ? enMovil : escritorio);
const bajar = (px) => ({ bajar: px });
const ESCENAS = [
  ['agenda', ''],
  ['persona', '', segun('.m-barra-avatar', '[aria-label="Más opciones"]')],
  ['buscador', '', ev('mecha-chispa-open')],
  ...(movil ? [] : [['avisos', '', '.m-barra-icono']]),
  ['cita-inspector', '', '[data-mecha-cita]'],
  ['cita-nueva', '', segun('.ag-primario-accion', '.ag-fab')],
  ...(movil ? [] : [['agenda-filtros', '', t('Filtros')]]),
  ['citas', 'citas'],
  ['lista-espera', 'lista-espera'],
  ['caja', 'caja'],
  ['caja-venta', 'caja', t('Nueva venta')],
  ['caja-bono', 'caja', t('Vender bono')],
  ['caja-abrir', 'caja', t('Abrir caja')],
  ['caja-gastos', 'caja', t('Gastos')],
  ['caja-cierres', 'caja', t('Cierres')],
  ['presupuestos', 'presupuestos'],
  ['clientes', 'clientes'],
  ['clientes-ficha', 'clientes', '.mc-clienta'],
  ['bandeja', 'bandeja'],
  ['campanas', 'campanas'],
  ['resenas', 'resenas'],
  ['salon', 'salon'],
  ['numeros', 'informes'],
  ['numeros-ingresos', 'informes', t('Ingresos')],
  ['numeros-agenda', 'informes', t('Agenda')],
  ['numeros-clientas', 'informes', t('Clientas')],
  ['numeros-registros', 'informes', t('Registros')],
  ['equipo', 'equipo'],
  ['equipo-persona', 'equipo', '.n-fila'],
  ['equipo-turnos', 'equipo', t('Turnos')],
  ['equipo-rendimiento', 'equipo', t('Rendimiento')],
  ['equipo-comisiones', 'equipo', t('Comisiones')],
  ['equipo-horario', 'equipo', t('Control horario')],
  ['jornada', 'mi-jornada'],
  ['stock', 'inventario'],
  ['stock-producto', 'inventario', '.n-fila'],
  ['ajustes', 'configuracion'],
  ['ajustes-salon', 'configuracion', t('Tu salón')],
  ['ajustes-agenda', 'configuracion', t('Agenda y servicios')],
  ['ajustes-reservas', 'configuracion', t('Reservas y pagos')],
  ['ajustes-mensajes', 'configuracion', t('Mensajes')],
  ['ajustes-equipo', 'configuracion', t('Equipo y accesos')],
  ['ajustes-cuenta', 'configuracion', t('Tu cuenta')],
  ['ayuda', 'ayuda'],
  ['bajando-numeros', 'informes', bajar(760)],
  ['bajando-stock', 'inventario', bajar(900)],
  ['bajando-caja', 'caja', bajar(560)],
  ['hoja-organizar', '', ...segun([t('Organizar')], ['[aria-label="Más"]', t('Organizar')])],
  ['hoja-manual', 'citas', '[aria-label="Cómo funciona esta pantalla"]'],
  ['hoja-cobro', 'caja', t('Carmen Ruiz')],
  ['hoja-cobro-detalle', 'caja', t('Hugo Morales')],
  ['hoja-gasto', 'caja', t('Gastos'), t('Apuntar gasto')],
  ['hoja-presupuesto', 'presupuestos', t('Nuevo presupuesto')],
  ['hoja-clienta', 'clientes', segun(t('Nueva clienta'), t('Nueva'))],
  ['hoja-campana', 'campanas', t('Nueva campaña')],
  ['hoja-persona', 'equipo', 'button:has-text("Añadir profesional")'],
  ['hoja-producto', 'inventario', t('Nuevo producto')],
  ['hoja-espera', 'lista-espera', t('Añadir')],
  ['hoja-espera-menu', 'lista-espera', '[aria-label^="Más acciones"]'],
  ['hoja-servicio', 'configuracion?tab=servicios', '.aj-fila'],
  ...['general', 'horarios', 'recursos', 'servicios', 'agenda', 'plantillas', 'presupuestos', 'migracion_magica', 'asistente',
    'reserva', 'directorio', 'politicas', 'pagos', 'fiscal', 'notificaciones', 'lista_espera', 'resenas', 'recompensas',
    'accesos', 'comisiones', 'jornada', 'cuenta', 'plan', 'referidos', 'privacidad', 'soporte']
    .map((tab) => [`aj-${tab}`, `configuracion?tab=${tab}`]),
];

function medir() {
  const canales = (c) => {
    const m = /rgba?\(([^)]+)\)/.exec(c);
    if (!m) return null;
    const p = m[1].replace(/\//g, ' ').replace(/,/g, ' ').trim().split(/\s+/).map(Number);
    return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
  };
  const sobre = (f, b) => {
    const a = f[3];
    return [f[0] * a + b[0] * (1 - a), f[1] * a + b[1] * (1 - a), f[2] * a + b[2] * (1 - a), 1];
  };
  const lum = ([r, g, b]) => {
    const l = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * l(r) + 0.7152 * l(g) + 0.0722 * l(b);
  };
  const ratio = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  const base = document.documentElement.hasAttribute('data-tema') ? [0, 0, 0, 1] : [255, 255, 255, 1];
  const fondoDe = (el) => {
    const capas = [];
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.backgroundImage !== 'none') return null;
      const c = canales(s.backgroundColor);
      if (c && c[3] > 0) { capas.push(c); if (c[3] === 1) break; }
    }
    return capas.reverse().reduce((b, f) => sobre(f, b), base);
  };
  const opacidadDe = (el) => {
    let o = 1;
    for (let e = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
    return o;
  };
  const limpia = (e) => (typeof e?.className === 'string'
    ? e.className.trim().split(/\s+/).filter((c) => !c.startsWith('r-') && !c.startsWith('css-')).slice(0, 2).join('.') : '');
  const nombre = (el) => {
    const c = limpia(el);
    const p = limpia(el.parentElement);
    return `${p ? `.${p} > ` : ''}${el.tagName.toLowerCase()}${c ? `.${c}` : ''}`;
  };
  const fallos = new Map();
  const paseo = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = paseo.nextNode(); n; n = paseo.nextNode()) {
    const texto = n.textContent.trim();
    if (!texto) continue;
    const el = n.parentElement;
    if (!el || ['SCRIPT', 'STYLE', 'NOSCRIPT', 'OPTION'].includes(el.tagName)) continue;
    if (el.closest('[disabled],[aria-disabled="true"]')) continue;
    const s = getComputedStyle(el);
    if (s.visibility === 'hidden' || s.display === 'none') continue;
    const caja = el.getBoundingClientRect();
    if (caja.width < 2 || caja.height < 2) continue;
    const icono = /ionicons|material/i.test(s.fontFamily);
    const color = canales(s.color);
    if (!color || color[3] === 0) continue;
    const fondo = fondoDe(el);
    if (!fondo) continue;
    const o = opacidadDe(el);
    if (o < 0.02) continue;
    const tinta = sobre([color[0], color[1], color[2], color[3] * o], fondo);
    const r = ratio(tinta, fondo);
    const px = parseFloat(s.fontSize);
    // Un icono no es texto: le basta 3:1, como a cualquier control.
    if (r >= (icono || px >= 24 || (px >= 18.66 && Number(s.fontWeight) >= 700) ? 3 : 4.5)) continue;
    const hex = (c) => `#${c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
    const clave = `${nombre(el)}|${hex(tinta)}|${hex(fondo)}`;
    const f = fallos.get(clave) ?? { sitio: nombre(el), tinta: hex(tinta), fondo: hex(fondo), ratio: Math.round(r * 100) / 100, px, veces: 0, ejemplo: icono ? 'icono' : texto.slice(0, 36) };
    f.veces += 1;
    fallos.set(clave, f);
  }
  return [...fallos.values()].sort((a, b) => a.ratio - b.ratio);
}

mkdirSync(carpeta, { recursive: true });
const navegador = await chromium.launch();
const pagina = await navegador.newPage({
  viewport: movil ? { width: 390, height: 844 } : { width: 1440, height: 900 },
  deviceScaleFactor: movil ? 2 : 1,
  isMobile: movil,
  hasTouch: movil,
});
if (!claro) await pagina.addInitScript(() => localStorage.setItem('mecha:tema', 'dark'));
const errores = [];
pagina.on('pageerror', (e) => errores.push(e.message.slice(0, 160)));

await pagina.goto(`${BASE}/demo.html?share=1`, { waitUntil: 'domcontentloaded' });
await pagina.waitForTimeout(2500);
await pagina.getByRole('button', { name: 'Rechazar' }).first().click({ timeout: 3000 }).catch(() => {});
await pagina.waitForTimeout(4000);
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

async function hacer(paso) {
  const f = marco();
  if (typeof paso === 'string') {
    await f.locator(paso).first().click({ timeout: 6000, force: true });
  } else if (paso.texto) {
    await f.getByText(paso.texto, { exact: true }).first().click({ timeout: 6000, force: true });
  } else if (paso.evento) {
    await f.evaluate((e) => window.dispatchEvent(new CustomEvent(e)), paso.evento);
  } else if (paso.bajar) {
    await f.evaluate((px) => { const p = document.querySelector('.n-pagina'); if (p) p.scrollTop = px; }, paso.bajar);
  }
  await pagina.waitForTimeout(1300);
}

let total = 0;
const fallidas = [];
for (const [nombre, ruta, ...pasos] of ESCENAS) {
  if (solo && !nombre.includes(solo)) continue;
  await marco().goto(`${BASE}/app/${ruta}${ruta.includes('?') ? '&' : '?'}demo=1`, { waitUntil: 'domcontentloaded' }).catch(() => {});
  await pagina.waitForTimeout(3300);
  try {
    for (const p of pasos) await hacer(p);
  } catch (e) {
    fallidas.push(`${nombre}: ${e.message.split('\n')[0].slice(0, 110)}`);
  }
  if (!sinFotos) await pagina.screenshot({ path: path.join(carpeta, `${nombre}${movil ? '-movil' : ''}-${TEMA}.png`) });
  const fallos = await marco().evaluate(medir).catch(() => []);
  if (fallos.length) {
    console.log(`\n${nombre}: ${fallos.length}`);
    for (const f of fallos) console.log(`  ${String(f.ratio).padEnd(5)} ${f.tinta} sobre ${f.fondo} ${f.px}px x${f.veces}  ${f.sitio}  «${f.ejemplo}»`);
  } else console.log(`${nombre}: bien`);
  total += fallos.length;
}
console.log(`\nTotal por debajo de AA: ${total}`);
if (fallidas.length) console.log(`\nNo se pudo abrir:\n  ${fallidas.join('\n  ')}`);
if (errores.length) console.log(`\nErrores de pagina: ${[...new Set(errores)].slice(0, 5).join(' | ')}`);
await navegador.close();
