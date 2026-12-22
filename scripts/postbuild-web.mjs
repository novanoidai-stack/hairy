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
import { execFileSync } from 'node:child_process';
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

// Las paginas publicas tienen su propio build. Va aqui, antes de los early-exit de abajo, para que
// salga tambien cuando el index.html ya estuviera parcheado.
execFileSync(process.execPath, [join(root, 'scripts', 'build-portal.mjs')], { stdio: 'inherit' });

const indexPath = join(root, 'web', 'app', 'index.html');

if (!existsSync(indexPath)) {
  console.error('[postbuild-web] No existe web/app/index.html (¿fallo el export?)');
  process.exit(1);
}

let html = readFileSync(indexPath, 'utf8');

// Expo en modo "single" ignora app/+html.tsx y saca <html lang="en">. Con el texto en
// espanol, Chrome ofrecia traducir la app y, si el salon le daba a "traducir siempre",
// el traductor cambiaba los nodos de texto por debajo de React: al primer re-render la
// pantalla caia con "Failed to execute 'removeChild' on 'Node'" (la caja, 1 dic 2026).
// Va antes del early-exit para que se aplique aunque el splash ya estuviera.
const etiquetaHtml = /<html[^>]*>/;
if (!etiquetaHtml.test(html)) {
  console.error('[postbuild-web] No encuentro la etiqueta <html> en web/app/index.html: no puedo fijar el idioma.');
  process.exit(1);
}
html = html.replace(etiquetaHtml, '<html lang="es" translate="no">');
writeFileSync(indexPath, html, 'utf8');

if (html.includes('mecha-splash')) {
  console.log('[postbuild-web] index.html ya tiene el splash, nada que hacer.');
  process.exit(0);
}

// El tema se pone antes de pintar nada, y por eso va en linea: como fichero aparte seria un viaje
// mas por la red antes del primer pixel, y con el bundle seria un destello blanco de varios segundos
// en cada recarga. /app tiene 'unsafe-inline' en su CSP (ver vercel.json); las paginas publicas no
// llevan este script. Misma logica que lib/tema.ts: scripts/vigilantes/tema.test.mjs lo comprueba.
const SCRIPT_TEMA = `(function(){try{var m=localStorage.getItem('mecha:tema');if(m==='dark'||(m==='system'&&matchMedia('(prefers-color-scheme: dark)').matches)){document.documentElement.setAttribute('data-tema','oscuro');document.querySelector('meta[name="theme-color"]').setAttribute('content','#000000')}}catch(e){}})()`;

// Con la marca del negocio puesta (lib/negocio/marca.ts la recuerda en este navegador), la carga ya
// sale con su logo y la pestana con su nombre. La demo va en un iframe y no la toca.
const SCRIPT_MARCA = `(function(){try{if(window.top!==window.self)return;var m=JSON.parse(localStorage.getItem('mecha:marca')||'null');if(!m)return;if(m.nombre)document.title=m.nombre;if(m.tema==='oscuro')document.documentElement.setAttribute('data-marca-oscura','');var s=document.querySelector('.mecha-splash-mark');if(!s||!/^https:/.test(m.logo||''))return;var i=new Image();i.className='mecha-splash-logo';i.alt='';i.onerror=function(){i.remove()};i.src=m.logo;s.replaceWith(i)}catch(e){}})()`;

const headInject = `
    <meta name="theme-color" content="#FFFFFF" />
    <script>${SCRIPT_TEMA}</script>
    <link rel="icon" href="/favicon.svg" />
    <link rel="apple-touch-icon" href="/assets/apple-touch-icon.png" />
    <meta name="apple-mobile-web-app-title" content="Mecha" />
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
      .mecha-splash-logo { height: 52px; max-width: 220px; object-fit: contain; }
      .mecha-splash-spinner {
        width: 22px; height: 22px; border-radius: 50%;
        border: 2px solid rgba(0,0,0,0.12); border-top-color: #1D1D1F; animation: mecha-splash-gira .8s linear infinite;
      }
      .mecha-splash-hint { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Helvetica Neue", Arial, sans-serif; font-size: 13px; color: #6E6E73; }
      @keyframes mecha-splash-gira { to { transform: rotate(1turn); } }
      @media (prefers-reduced-motion: reduce) { .mecha-splash-spinner { animation-duration: 2.4s; } }
      html[data-tema="oscuro"], html[data-tema="oscuro"] body, html[data-tema="oscuro"] #root, html[data-tema="oscuro"] .mecha-splash { background: #000; color-scheme: dark; }
      html[data-tema="oscuro"] .mecha-splash-mark { fill: #F5F5F7; }
      html[data-tema="oscuro"]:not([data-marca-oscura]) .mecha-splash-logo { background: #fff; padding: 6px 12px; border-radius: 8px; }
      html[data-tema="oscuro"] .mecha-splash-spinner { border-color: rgba(255,255,255,0.18); border-top-color: #F5F5F7; }
      html[data-tema="oscuro"] .mecha-splash-hint { color: #86868B; }
    </style>
`;

const splashHtml = `<div class="mecha-splash" id="mecha-splash" aria-hidden="true">
      <svg class="mecha-splash-mark" viewBox="0 0 64 64" role="img" aria-label="Mecha"><path d="M32 3C20 17 12 29 12 42c0 11 8 19 18 19C21 53 20 41 27 30c3-5 5-12 5-27Zm3 12c2 10 7 15 11 22 3 6 3 13-1 18 7-4 11-11 11-19 0-10-11-13-21-21Z"/></svg>
      <div class="mecha-splash-spinner"></div>
      <div class="mecha-splash-hint">Abriendo tu agenda…</div>
    </div><script>${SCRIPT_MARCA}</script>`;

html = html.replace('</head>', `${headInject}</head>`);
html = html.replace('<div id="root"></div>', `<div id="root">${splashHtml}</div>`);
html = html.replace('<title>Mecha</title>', '<title>Mecha — Software de gestión para salones</title>');

writeFileSync(indexPath, html, 'utf8');
console.log('[postbuild-web] Splash + preconnects inyectados en web/app/index.html');
