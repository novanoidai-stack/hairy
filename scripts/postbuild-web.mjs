// Post-build del export web (expo export -p web --output-dir web/app).
// El index.html que genera Expo es un cascaron vacio: mientras el bundle (~7 MB)
// descarga y arranca, el usuario veia una pantalla BLANCA varios segundos.
// Este script inyecta en web/app/index.html:
//   1. Un splash de marca inline (fondo blanco + la m + spinner CSS puro) dentro
//      de #root: pinta al instante y React lo reemplaza solo al montar.
//   2. preconnect a Supabase y a las fuentes + la hoja de Google Fonts, para que
//      esas conexiones avancen en paralelo con la descarga del bundle (antes las
//      inyectaba el propio bundle en runtime, tarde).
// Y ademas copia el motor de comisiones a web/assets (ver mas abajo).
// Vercel ejecuta build:web, asi que el deploy lleva esto siempre.
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

// ---------------------------------------------------------------------------
// Motor de comisiones para la landing publica
//
// /calculadora-comisiones es HTML estatico y no pasa por el bundle de Expo, pero
// tiene que calcular EXACTAMENTE igual que el simulador de dentro de la app. En
// vez de duplicar la logica (que acabaria dando cifras distintas en el marketing
// y en el producto), se copia el modulo tal cual: es JavaScript puro ESM sin
// dependencias justo para poder hacer esto.
//
// Las copias van gitignoradas: la fuente unica vive en lib/comisiones/.
// Este bloque va ANTES de los early-exit de abajo a proposito, para que se ejecute
// aunque el index.html ya estuviera parcheado.
// ---------------------------------------------------------------------------
const destinoComisiones = join(root, 'web', 'assets', 'comisiones');
mkdirSync(destinoComisiones, { recursive: true });
for (const fichero of ['motor.js', 'parametrosLegales.js']) {
  const origen = join(root, 'lib', 'comisiones', fichero);
  if (!existsSync(origen)) {
    console.error(`[postbuild-web] Falta lib/comisiones/${fichero}: la calculadora publica no funcionara.`);
    process.exit(1);
  }
  copyFileSync(origen, join(destinoComisiones, fichero));
}
console.log('[postbuild-web] Motor de comisiones copiado a web/assets/comisiones/');

const indexPath = join(root, 'web', 'app', 'index.html');

if (!existsSync(indexPath)) {
  console.error('[postbuild-web] No existe web/app/index.html (¿fallo el export?)');
  process.exit(1);
}

let html = readFileSync(indexPath, 'utf8');

if (html.includes('mecha-splash')) {
  console.log('[postbuild-web] index.html ya tiene el splash, nada que hacer.');
  process.exit(0);
}

const headInject = `
    <meta name="theme-color" content="#FFFFFF" />
    <meta name="robots" content="noindex, nofollow" />
    <link rel="preconnect" href="https://vtrggiogjrhqtwbhbgia.supabase.co" crossorigin />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin />
    <!-- UNICA hoja de fuentes de la app (antes se pedia tambien desde _layout.tsx y
         WebScrollbarStyles: tres descargas de lo mismo). Las tres familias que usa
         el software: Inter (texto), Bricolage Grotesque (titulares) e Instrument
         Serif. Se carga sin bloquear el render (media=print + onload) para que el
         splash pinte de inmediato; el <noscript> cubre el caso sin JS. -->
    <link rel="preload" as="style" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Bricolage+Grotesque:wght@600;700;800&family=Instrument+Serif:ital@0;1&display=swap" />
    <link rel="stylesheet" media="print" onload="this.media='all';this.onload=null" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Bricolage+Grotesque:wght@600;700;800&family=Instrument+Serif:ital@0;1&display=swap" />
    <noscript><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Bricolage+Grotesque:wght@600;700;800&family=Instrument+Serif:ital@0;1&display=swap" /></noscript>
    <style id="mecha-splash-css">
      #root { background: #fff; }
      .mecha-splash {
        position: fixed; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
        gap: 14px; background: #fff; z-index: 0;
      }
      .mecha-splash-mark { width: 34px; height: 34px; fill: #1D1D1F; }
      .mecha-splash-spinner {
        width: 22px; height: 22px; border-radius: 50%;
        border: 2px solid rgba(0,0,0,0.12); border-top-color: #1D1D1F; animation: mecha-splash-gira .8s linear infinite;
      }
      .mecha-splash-hint { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Helvetica Neue", Arial, sans-serif; font-size: 13px; color: #6E6E73; }
      @keyframes mecha-splash-gira { to { transform: rotate(1turn); } }
      @media (prefers-reduced-motion: reduce) { .mecha-splash-spinner { animation-duration: 2.4s; } }
    </style>
`;

const splashHtml = `<div class="mecha-splash" id="mecha-splash" aria-hidden="true">
      <svg class="mecha-splash-mark" viewBox="0 0 64 64" role="img" aria-label="Mecha"><path d="M7 60V27C7 15 14 8 22 8c6 0 10 3 12 8 3-5 7-8 13-8 7 0 11 5 11 13 0 14-7 23-9 39-5-14-3-26 0-36 1-5 0-8-4-8-5 0-9 5-9 12v32H25V30c0-7-2-11-6-11-4 0-7 4-7 9v32Z"/></svg>
      <div class="mecha-splash-spinner"></div>
      <div class="mecha-splash-hint">Cargando tu salón…</div>
    </div>`;

html = html.replace('</head>', `${headInject}</head>`);
html = html.replace('<div id="root"></div>', `<div id="root">${splashHtml}</div>`);
html = html.replace('<title>Mecha</title>', '<title>Mecha — Software de gestión para salones</title>');

writeFileSync(indexPath, html, 'utf8');
console.log('[postbuild-web] Splash + preconnects inyectados en web/app/index.html');
