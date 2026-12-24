// Las paginas publicas no cargan la app de gestion (H-8.2). Era el problema mas caro del portal:
// 969 KB de JavaScript comprimido y 10,9 s hasta la primera pregunta en un movil normal. Se arreglo
// sacandolas a web/portal, y este vigilante existe porque eso se puede deshacer en silencio: basta
// un import descuidado o una reescritura perdida en vercel.json, y nada se rompe, solo se hace lento.
//
// Mira cuatro cosas:
//   1. Toda ruta publica se reescribe a su pagina ANTES del comodin de la app.
//   2. La plantilla no lleva scripts ni estilos en linea, y su CSP no admite `unsafe-inline`
//      (LENGUAJE.md).
//   3. En los textos no se nombra a Mecha: en el portal manda el salon.
//   4. Si hay build, el peso no pasa del presupuesto y no lleva claves heredadas.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { RAIZ, leer, hallazgo } from './nucleo.mjs';

export const RUTAS_PUBLICAS = {
  '/app/r/:slug': 'reserva',
  '/app/cita/:id': 'cita',
  '/app/pago/:ref': 'pago',
  '/app/pagar/:token': 'pagar',
  '/app/presupuesto/:token': 'presupuesto',
  '/app/contacto/:slug': 'contacto',
  '/app/resena/:slug': 'resena',
  '/app/inicio/:slug': 'inicio',
  '/app/club/:slug': 'club',
  '/app/tienda/:slug': 'tienda',
  '/app/domicilio/:slug': 'domicilio',
};

// Lo que descarga cada pagina antes de pintar, comprimido. La reserva es la que mas se abre desde la
// calle; el club lleva los juegos.
export const PRESUPUESTO = {
  reserva: { js: 43, css: 8 },
  inicio: { js: 26, css: 11 },
  club: { js: 49, css: 16 },
  tienda: { js: 37, css: 11 },
  domicilio: { js: 34, css: 11 },
  recorrido: { js: 30, css: 11 },
};

const PLANTILLA = 'components/portal/plantilla.html';
const TEXTOS = ['lib/portalI18n.ts', ...readdirSync(path.join(RAIZ, 'lib/portal/textos')).map((f) => `lib/portal/textos/${f}`)];

export function comprobarReescrituras(vercel) {
  const fallos = [];
  const fuentes = vercel.rewrites.map((r) => r.source);
  const comodin = fuentes.indexOf('/app/:path*');
  for (const [ruta, pagina] of Object.entries(RUTAS_PUBLICAS)) {
    const i = fuentes.indexOf(ruta);
    if (i === -1) fallos.push(`${ruta} no se reescribe`);
    else if (comodin !== -1 && i > comodin) fallos.push(`${ruta} va detras del comodin de la app`);
    else if (vercel.rewrites[i].destination !== `/portal/${pagina}.html`) fallos.push(`${ruta} apunta a ${vercel.rewrites[i].destination}`);
  }
  return fallos;
}

// Sin nada en linea, y sin que la politica floja del resto de la web le caiga encima.
export function comprobarCsp(vercel) {
  const regla = vercel.headers.find((h) => h.source.startsWith('/app/(r|'));
  const csp = regla?.headers.find((h) => h.key === 'Content-Security-Policy')?.value;
  if (!csp) return ['las paginas publicas no tienen CSP propia'];
  const fallos = [];
  if (csp.includes('unsafe-inline')) fallos.push('la CSP del portal permite unsafe-inline');
  if (csp.includes('unsafe-eval')) fallos.push('la CSP del portal permite unsafe-eval');
  const floja = vercel.headers.find((h) => h.source.startsWith('/((?!'));
  for (const ruta of Object.keys(RUTAS_PUBLICAS)) {
    const prefijo = ruta.split('/').slice(1, 3).join('/');
    if (floja && !floja.source.includes(`${prefijo}/`)) fallos.push(`la CSP general tambien cae sobre /${prefijo}`);
  }
  return fallos;
}

export function comprobarPlantilla(html) {
  const fallos = [];
  if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) fallos.push('script en linea');
  if (/\sstyle=/i.test(html) || /<style/i.test(html)) fallos.push('estilos en linea');
  if (/\bmecha\b/i.test(html)) fallos.push('nombra a Mecha');
  return fallos;
}

// Lo que ve la clienta: claves del diccionario con el nombre de la marca dentro.
export function textosConMarca(fuente) {
  return fuente.split('\n').filter((l) => /^\s+\w+: ['"`].*\bmecha\b/i.test(l)).map((l) => l.trim());
}

export function pesoInicial(dir, html) {
  const rutas = [...html.matchAll(/(?:src|href)="\/portal\/assets\/([^"]+\.(js|css))"/g)];
  const kb = { js: 0, css: 0 };
  for (const [, fichero, tipo] of rutas) {
    const ruta = path.join(dir, fichero);
    if (existsSync(ruta)) kb[tipo] += gzipSync(readFileSync(ruta)).length / 1024;
  }
  return kb;
}

async function ejecutar() {
  const hallazgos = [];
  const bloquear = (clave, titulo, detalle, fichero) =>
    hallazgos.push(hallazgo({ clave: `portal-ligero/${clave}`, nivel: 'bloqueante', ambito: 'rendimiento', titulo, detalle, fichero }));

  for (const fallo of comprobarReescrituras(JSON.parse(leer('vercel.json')))) {
    bloquear(`reescritura:${fallo}`, `Ruta publica mal reescrita: ${fallo}`, 'Sin esta reescritura la clienta descarga la app de gestion entera. Revisa `rewrites` en vercel.json.', 'vercel.json');
  }
  for (const fallo of comprobarCsp(JSON.parse(leer('vercel.json')))) {
    bloquear(`csp:${fallo}`, `CSP de las paginas publicas: ${fallo}`, 'LENGUAJE.md: las publicas nuevas van sin unsafe-inline. Revisa `headers` en vercel.json.', 'vercel.json');
  }
  for (const fallo of comprobarPlantilla(leer(PLANTILLA))) {
    bloquear(`plantilla:${fallo}`, `La plantilla de las paginas publicas tiene ${fallo}`, 'LENGUAJE.md: nada en linea, para poder quitar unsafe-inline de la CSP. Y en el portal manda el salon.', PLANTILLA);
  }
  for (const fichero of TEXTOS) {
    for (const linea of textosConMarca(leer(fichero))) {
      bloquear(`marca:${linea.slice(0, 40)}`, 'Un texto del portal nombra a Mecha', `«${linea}». En el portal manda el salon: Mecha desaparece.`, fichero);
    }
  }

  const dir = path.join(RAIZ, 'web/portal');
  const pagina = path.join(dir, 'reserva.html');
  if (!existsSync(pagina)) {
    // Regla de la casa: quien afirma que hay build no puede salir en verde sin mirarlo.
    if (process.env.VIGILAR_BUNDLE === '1') {
      bloquear('sin-build', 'Se pidio mirar el build del portal y no existe', 'web/portal/reserva.html no esta. Ejecuta npm run build:web.', 'web/portal');
    }
    return hallazgos;
  }
  for (const [nombre, tope] of Object.entries(PRESUPUESTO)) {
    const html = path.join(dir, `${nombre}.html`);
    if (!existsSync(html)) {
      bloquear(`sin-pagina:${nombre}`, `El build del portal no ha hecho ${nombre}.html`, 'Revisa PAGINAS en scripts/build-portal.mjs.', 'web/portal');
      continue;
    }
    const kb = pesoInicial(path.join(dir, 'assets'), readFileSync(html, 'utf8'));
    if (kb.js > tope.js) bloquear(`peso-js:${nombre}`, `La pagina ${nombre} carga ${kb.js.toFixed(1)} KB de JS (tope ${tope.js})`, 'Alguien ha metido algo pesado en el camino inicial. Cargalo bajo demanda o quitalo.', 'web/portal');
    if (kb.css > tope.css) bloquear(`peso-css:${nombre}`, `La pagina ${nombre} carga ${kb.css.toFixed(1)} KB de CSS (tope ${tope.css})`, 'Revisa components/portal/estilos.css y el .css de esa pagina.', 'web/portal');
  }
  // Partida en dos para no ser ella misma un hallazgo del vigilante `claves`.
  const cabeceraJwt = 'eyJhbGciOiJIUzI1NiIs' + 'InR5cCI6IkpXVCJ9';
  for (const f of readdirSync(path.join(dir, 'assets'))) {
    if (readFileSync(path.join(dir, 'assets', f), 'utf8').includes(cabeceraJwt)) {
      bloquear(`clave:${f}`, `${f} lleva una clave heredada`, 'Las heredadas estan muertas: el portal daria 401. Revisa EXPO_PUBLIC_SUPABASE_ANON_KEY.', 'web/portal');
    }
  }
  return hallazgos;
}

export default {
  nombre: 'portal-ligero',
  ambito: 'rendimiento',
  descripcion: 'Las paginas publicas no cargan la app de gestion y siguen siendo del salon',
  ejecutar,
};
