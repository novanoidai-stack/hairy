#!/usr/bin/env node
// Recorre Inicio entero con la vista previa local (sin cuenta y sin backend) y saca una
// captura de cada paso, en escritorio y en movil. Sirve para mirarlo con los ojos.
//
//   node scripts/capturar-inicio.mjs <carpeta> [puerto]
//
// Con TEMA=oscuro en el entorno, en oscuro.

import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';

const carpeta = process.argv[2] ?? 'capturas-inicio';
const puerto = process.argv[3] ?? '8105';
const BASE = `http://localhost:${puerto}/app/inicio`;
mkdirSync(carpeta, { recursive: true });

// Una imagen cualquiera: la lectura simulada no la mira.
const foto = path.join(tmpdir(), 'carta-prueba.png');
writeFileSync(foto, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));

const navegador = await chromium.launch();
const errores = [];

async function pagina(nombre, ancho, alto, movil) {
  const contexto = await navegador.newContext({
    viewport: { width: ancho, height: alto }, deviceScaleFactor: movil ? 2 : 1, isMobile: movil, hasTouch: movil,
  });
  if (process.env.TEMA === 'oscuro') await contexto.addInitScript(() => localStorage.setItem('mecha:tema', 'dark'));
  const p = await contexto.newPage();
  p.on('pageerror', (e) => errores.push(`${nombre}: ${e.message.slice(0, 200)}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/favicon|vercel|_vercel|Failed to load resource/.test(m.text())) errores.push(`${nombre}: ${m.text().slice(0, 200)}`); });
  return p;
}

const foto2 = async (p, sufijo, nombre) => {
  await p.waitForTimeout(450);
  await p.screenshot({ path: path.join(carpeta, `${nombre}-${sufijo}.png`) });
  console.log(`  ${nombre}-${sufijo}`);
};

async function completo(sufijo, ancho, alto, movil) {
  const p = await pagina(`completo-${sufijo}`, ancho, alto, movil);
  await p.goto(`${BASE}?vista=nuevo`, { waitUntil: 'domcontentloaded' });
  await p.getByRole('heading', { name: /cómo se llama/i }).waitFor();
  await p.waitForTimeout(700);
  await foto2(p, sufijo, '01-salon-sugerencias');
  await p.getByRole('button', { name: /Salón Ana Calle Mayor/ }).click();
  await foto2(p, sufijo, '02-salon-elegido');
  await p.getByRole('button', { name: 'Seguir', exact: true }).click();

  await p.getByRole('heading', { name: /quién trabaja/i }).waitFor();
  await foto2(p, sufijo, '03-equipo');
  await p.getByRole('button', { name: 'Somos más' }).click();
  const nuevo = p.getByLabel('Añadir a alguien');
  await nuevo.fill('Marta');
  await nuevo.press('Enter');
  await nuevo.fill('Lucía');
  await nuevo.press('Enter');
  await foto2(p, sufijo, '04-equipo-varios');
  await p.getByRole('button', { name: 'Seguir', exact: true }).click();

  await p.getByRole('heading', { name: /qué haces/i }).waitFor();
  await foto2(p, sufijo, '05-servicios');
  await p.setInputFiles('input[type=file]', foto);
  await p.getByText('Leyendo tu carta').waitFor();
  await foto2(p, sufijo, '06-servicios-leyendo');
  await p.getByText(/He sacado/).waitFor({ timeout: 8000 });
  await p.waitForTimeout(1600);
  await foto2(p, sufijo, '07-servicios-leidos');
  await p.getByRole('button', { name: 'Seguir', exact: true }).click();
  await p.getByText(/Falta el precio/).waitFor();
  await foto2(p, sufijo, '08-servicios-falta-precio');
  await p.getByLabel('Precio de Recogido novia').fill('55');
  await p.getByRole('button', { name: 'Seguir', exact: true }).click();

  await p.getByRole('heading', { name: /cuándo abres/i }).waitFor();
  await foto2(p, sufijo, '09-horario');
  // Arrastre: se borra la comida de lunes a viernes.
  const l = await p.locator('.i-lienzo').boundingBox();
  const y = (h) => l.y + ((h - 7) / 15) * l.height;
  const x = (d) => l.x + ((d + 0.5) / 7) * l.width;
  await p.mouse.move(x(0), y(14.1));
  await p.mouse.down();
  await p.mouse.move(x(4), y(15.9), { steps: 8 });
  await p.mouse.up();
  await foto2(p, sufijo, '10-horario-pausa');
  await p.getByRole('button', { name: 'Seguir', exact: true }).click();

  await p.getByRole('heading', { name: /traes a tus clientas/i }).waitFor();
  await foto2(p, sufijo, '11-clientas');
  await p.locator('input[type=file]').first().setInputFiles(foto);
  await p.getByText(/He encontrado/).waitFor({ timeout: 8000 });
  await foto2(p, sufijo, '12-clientas-leidas');
  await p.getByRole('button', { name: 'Preparar mi salón' }).click();
  await p.getByRole('heading', { name: /Preparando/ }).waitFor();
  await p.waitForTimeout(700);
  await foto2(p, sufijo, '13-preparando');
  await p.locator('.i-panel').waitFor({ timeout: 12000 });
  await foto2(p, sufijo, '14-listo');
  await p.getByRole('button', { name: 'QR' }).click();
  await foto2(p, sufijo, '15-listo-qr');
  await p.getByRole('button', { name: 'Ocultar' }).click();
  await foto2(p, sufijo, '16-pastilla');
  await p.context().close();
}

async function caso(vista, sufijo, ancho, alto, movil, accion) {
  const p = await pagina(`${vista}-${sufijo}`, ancho, alto, movil);
  await p.goto(`${BASE}?vista=${vista}`, { waitUntil: 'domcontentloaded' });
  // Se espera a la pantalla, no a un reloj: con la maquina cargada saldria el splash.
  await p.locator('.i-raiz, .i-agenda-falsa').first().waitFor({ timeout: 20000 });
  await p.waitForTimeout(500);
  if (accion) await accion(p);
  await foto2(p, sufijo, `caso-${vista}`);
  await p.context().close();
}

const irAServicios = async (p) => {
  await p.getByRole('button', { name: 'Seguir', exact: true }).click();
  await p.getByRole('button', { name: 'Solo yo' }).click();
  await p.getByRole('heading', { name: /qué haces/i }).waitFor();
};

for (const [sufijo, ancho, alto, movil] of [['1440', 1440, 900, false], ['390', 390, 844, true]]) {
  console.log(`Ancho ${sufijo}`);
  await completo(sufijo, ancho, alto, movil);
  await caso('ilegible', sufijo, ancho, alto, movil, async (p) => {
    await irAServicios(p);
    await p.setInputFiles('input[type=file]', foto);
    await p.getByRole('alert').waitFor({ timeout: 6000 });
  });
  await caso('sin-conexion', sufijo, ancho, alto, movil, async (p) => {
    await irAServicios(p);
    await p.setInputFiles('input[type=file]', foto);
    await p.getByRole('alert').waitFor({ timeout: 6000 });
  });
  await caso('solo', sufijo, ancho, alto, movil, async (p) => {
    await p.getByRole('button', { name: 'Seguir', exact: true }).click();
    await p.getByRole('button', { name: 'Solo yo' }).click();
    await p.getByRole('heading', { name: /qué haces/i }).waitFor();
    await p.getByRole('button', { name: 'Barbería' }).click();
  });
  await caso('quince', sufijo, ancho, alto, movil);
  await caso('volver', sufijo, ancho, alto, movil);
  await caso('empleado', sufijo, ancho, alto, movil);
  await caso('configurado', sufijo, ancho, alto, movil);
  await caso('demo', sufijo, ancho, alto, movil);
}

if (errores.length) console.log(`\nErrores:\n${[...new Set(errores)].join('\n')}`);
else console.log('\nSin errores de pagina ni de consola.');
await navegador.close();
