// Servidor estatico local que reproduce el deploy de Vercel (vercel.json):
//   - sirve web/ como raiz                -> /  = landing, /acceso.html = login
//   - reescribe /app y /app/* al SPA      -> web/app/index.html (export de Expo)
// Un solo origen, un solo login. Sin dependencias (solo Node nativo).
//
// Uso:  node scripts/serve-web.mjs   (PORT configurable, por defecto 8080)
// Antes hay que generar el build del app:  npm run build:web

import http from 'node:http';
import { promises as fs } from 'node:fs';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', 'web');
const APP_INDEX = path.join(ROOT, 'app', 'index.html');
const PORT = Number(process.env.PORT) || 8080;

// Las paginas publicas se reescriben igual que en produccion, leyendolo de vercel.json: asi el
// espejo no puede contar otra cosa que el despliegue. Con ESPEJO_CSP=1 sirve tambien su CSP real,
// para comprobar que nada de lo que carga el portal se queda fuera.
const VERCEL = JSON.parse(readFileSync(path.resolve(__dirname, '..', 'vercel.json'), 'utf8'));
const REESCRITURAS_PORTAL = VERCEL.rewrites
  .filter((r) => r.destination.startsWith('/portal/'))
  .map((r) => ({ patron: new RegExp(`^${r.source.replace(/:[a-z]+/g, '[^/]+')}/?$`), destino: r.destination }));
const CSP_PORTAL = VERCEL.headers
  .find((h) => h.source.startsWith('/app/(r|'))
  ?.headers.find((h) => h.key === 'Content-Security-Policy')?.value;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  // Audio: sin esto el espejo servia los .wav y .mp3 como octet-stream y
  // Chrome se los tragaba de milagro (sniffing). Con <audio> y varios ficheros
  // a la vez, unos cargaban y otros no.
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

function contentType(file) {
  return MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
}

async function exists(file) {
  try {
    const st = await fs.stat(file);
    return st.isFile();
  } catch {
    return false;
  }
}

// Resuelve la peticion a un fichero dentro de web/ sin permitir traversal.
async function resolveFile(urlPath) {
  let pathname = decodeURIComponent(urlPath.split('?')[0].split('#')[0]);
  if (pathname === '/') pathname = '/index.html';

  // Candidato dentro de ROOT (web/)
  const candidate = path.normalize(path.join(ROOT, pathname));
  if (!candidate.startsWith(ROOT)) return null; // traversal -> fuera

  if (await exists(candidate)) return candidate;

  // Carpeta -> index.html
  if (await exists(path.join(candidate, 'index.html'))) {
    return path.join(candidate, 'index.html');
  }

  // Paginas publicas: van antes que la app, como en vercel.json.
  for (const { patron, destino } of REESCRITURAS_PORTAL) {
    if (patron.test(pathname) && (await exists(path.join(ROOT, destino)))) return path.join(ROOT, destino);
  }

  // Reescritura SPA del app (igual que rewrites de vercel.json): /app y /app/*
  if (pathname === '/app' || pathname.startsWith('/app/')) {
    if (await exists(APP_INDEX)) return APP_INDEX;
  }

  // Directorio publico: mismas reescrituras que vercel.json, si no el espejo
  // local da 404 en las URLs limpias que si funcionan en produccion.
  if (pathname === '/salones' || pathname === '/barberos-a-domicilio') {
    const f = path.join(ROOT, `${pathname.slice(1)}.html`);
    if (await exists(f)) return f;
  }
  if (/^\/salon\/[^/]+$/.test(pathname)) {
    const f = path.join(ROOT, 'salon.html');
    if (await exists(f)) return f;
  }
  if (pathname === '/calculadora-comisiones' || pathname === '/calculadora-ahorro-comisiones') {
    const f = path.join(ROOT, `${pathname.slice(1)}.html`);
    if (await exists(f)) return f;
  }

  return null;
}

// Mismas reglas de Cache-Control que vercel.json, para que medir en local se
// parezca a produccion. Los estaticos del export de Expo llevan hash en el
// nombre, asi que son immutable; el resto de /app (index.html, manifest) no.
const INMUTABLE = 'public, max-age=31536000, immutable';
function cacheControl(pathname) {
  if (pathname.startsWith('/app/_expo/') || pathname.startsWith('/app/assets/')) return INMUTABLE;
  if (pathname.startsWith('/portal/assets/')) return INMUTABLE;
  if (pathname.startsWith('/app')) return 'no-store, must-revalidate';
  if (/^\/assets\/.*\.(png|jpg|jpeg|gif|webp|avif|svg|ico|mp3|woff|woff2|ttf|otf)$/.test(pathname)) return INMUTABLE;
  if (/^\/assets\/.*\.(css|js)$/.test(pathname)) return 'public, max-age=600, stale-while-revalidate=86400';
  // Narracion y efectos de la demo: se regeneran con scripts/narrar-recorrido.mjs
  // y no cambian solos, asi que van inmutables como en vercel.json.
  if (/^\/narracion\/.*\.(mp3|wav)$/.test(pathname)) return INMUTABLE;
  return 'public, max-age=0, must-revalidate';
}

// Vercel comprime todo lo que sirve. Sin esto, medir tamanos en local engana:
// el bundle del app pasa de ~7 MB en claro a una fraccion por la red.
const brotli = promisify(zlib.brotliCompress);
const gzip = promisify(zlib.gzip);

const COMPRIMIBLE = /^(text\/|application\/(javascript|json|manifest|xml)|image\/svg)/;
function encoding(req, type) {
  if (!COMPRIMIBLE.test(type)) return null;
  const acepta = String(req.headers['accept-encoding'] || '');
  if (/\bbr\b/.test(acepta)) return 'br';
  if (/\bgzip\b/.test(acepta)) return 'gzip';
  return null;
}

// Cada fichero se comprime una vez, no en cada peticion. Con la calidad maxima de brotli (la de
// serie) y sin guardar, el bundle tardaba 10 s en salir y cada pasada de pruebas esperaba de mas.
const comprimidos = new Map();
async function comprimido(file, enc) {
  const { mtimeMs, size } = await fs.stat(file);
  const clave = `${enc}:${file}`;
  const guardado = comprimidos.get(clave);
  if (guardado?.version === `${mtimeMs}:${size}`) return guardado.cuerpo;
  const datos = await fs.readFile(file);
  const cuerpo = enc === 'br'
    ? await brotli(datos, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } })
    : await gzip(datos);
  comprimidos.set(clave, { version: `${mtimeMs}:${size}`, cuerpo });
  return cuerpo;
}

const server = http.createServer(async (req, res) => {
  try {
    const file = await resolveFile(req.url || '/');
    if (!file) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<h1>404</h1><p>No encontrado. Si esperabas el software, ejecuta primero <code>npm run build:web</code>.</p>');
      return;
    }
    const pathname = decodeURIComponent((req.url || '/').split('?')[0]);
    const type = contentType(file);
    const enc = encoding(req, type);
    const headers = { 'Content-Type': type, 'Cache-Control': cacheControl(pathname) };
    if (process.env.ESPEJO_CSP && CSP_PORTAL && REESCRITURAS_PORTAL.some((r) => r.patron.test(pathname))) {
      headers['Content-Security-Policy'] = CSP_PORTAL;
    }
    if (enc) {
      headers['Content-Encoding'] = enc;
      headers['Vary'] = 'Accept-Encoding';
    }
    // Lo que NO se comprime va con Content-Length y rangos, como en Vercel.
    // Sin Content-Length el servidor manda `Transfer-Encoding: chunked`, y con
    // un fichero de audio grande Chrome dispara `loadedmetadata` sin saber la
    // duracion: el reproductor sale con "0:00 / --:--" y no deja avanzar.
    // Medido: los .wav de 66 KB colaban, los de 300 KB en adelante no.
    if (!enc) {
      const { size } = await fs.stat(file);
      headers['Accept-Ranges'] = 'bytes';
      const rango = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ''));
      if (rango) {
        const desde = rango[1] ? parseInt(rango[1], 10) : 0;
        const hasta = rango[2] ? parseInt(rango[2], 10) : size - 1;
        if (desde >= size || hasta >= size || desde > hasta) {
          res.writeHead(416, { 'Content-Range': `bytes */${size}` });
          res.end();
          return;
        }
        headers['Content-Range'] = `bytes ${desde}-${hasta}/${size}`;
        headers['Content-Length'] = hasta - desde + 1;
        res.writeHead(206, headers);
        createReadStream(file, { start: desde, end: hasta }).pipe(res);
        return;
      }
      headers['Content-Length'] = size;
      res.writeHead(200, headers);
      createReadStream(file).pipe(res);
      return;
    }

    const cuerpo = await comprimido(file, enc);
    headers['Content-Length'] = cuerpo.length;
    res.writeHead(200, headers);
    res.end(cuerpo);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('500 ' + (err?.message || 'error'));
  }
});

server.listen(PORT, async () => {
  const hasBuild = await exists(APP_INDEX);
  console.log(`\n  Mecha — espejo local de Vercel`);
  console.log(`  Sirviendo:  ${ROOT}`);
  console.log(`  Landing:    http://localhost:${PORT}/`);
  console.log(`  Login:      http://localhost:${PORT}/acceso.html`);
  console.log(`  Software:   http://localhost:${PORT}/app`);
  if (!hasBuild) {
    console.log(`\n  AVISO: no existe web/app/index.html. Ejecuta:  npm run build:web\n`);
  } else {
    console.log('');
  }
});
