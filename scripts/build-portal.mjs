#!/usr/bin/env node
// Compila las paginas publicas (portal, gestion de la cita, pagos, presupuesto, contacto, resena y las
// de la web de un negocio: portada, club, tienda y barberos a domicilio).
//
// POR QUE ESTAN FUERA DE LA APP. Dentro del export de Expo, abrir /app/r/<slug> descargaba 969 KB
// comprimidos de JavaScript (5,2 MB en claro) de la app de gestion: medido en 4G lento con CPU
// x4, 10,9 s hasta ver la primera pregunta (H-8.2). Una clienta que llega desde Instagram se va
// antes. Aqui hay una pagina por ruta y solo lo que usa esa pagina.
//
// Se escriben en React normal y `react` se sustituye aqui por preact/compat, el alias de siempre de
// Preact: 4 KB en vez de 150. El compilador de tipos sigue viendo React, asi que `tsc` no depende
// de nada de esto.
//
// Las URL no cambian: vercel.json y scripts/serve-web.mjs reescriben /app/r/*, /app/cita/*... hacia
// web/portal/. Lo generado queda gitignorado, como web/app. La clave es la publishable (publica
// por diseno) y sale de donde la saca la app: la variable de entorno y, si falta, el valor del
// proyecto. Vercel solo define la clave, y solo en produccion: exigir las dos variables tumbaba
// alli el build entero, y el despliegue anterior seguia en pie sin que nadie viera el fallo.
//
// Uso: node scripts/build-portal.mjs   (lo llama scripts/postbuild-web.mjs)

import { build } from 'esbuild';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { manifiesto, paginaDeNegocio, paginaDeTodos } from './portal/documento.mjs';
import { loadSupabaseConfig } from './seo/data.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SALIDA = path.join(RAIZ, 'web', 'portal');
const ASSETS = path.join(SALIDA, 'assets');

// Una entrada por pagina. Si anades una, anade tambien su reescritura en vercel.json.
export const PAGINAS = ['reserva', 'cita', 'pago', 'pagar', 'presupuesto', 'contacto', 'resena', 'inicio', 'club', 'tienda', 'domicilio', 'recorrido'];

const ficheroEnv = path.join(RAIZ, '.env');
if (existsSync(ficheroEnv)) process.loadEnvFile(ficheroEnv);

// Misma lectura que las paginas SEO: entorno, .env y, al final, los valores del proyecto.
const { url, key: clave } = loadSupabaseConfig();
if (!url || !clave) {
  console.error('[build-portal] No hay URL o clave publica de Supabase: ni en el entorno ni por defecto.');
  process.exit(1);
}

const existentes = PAGINAS.filter((p) => existsSync(path.join(RAIZ, 'components/portal/paginas', `${p}.tsx`)));
const entradas = Object.fromEntries(existentes.map((p) => [p, path.join(RAIZ, 'components/portal/paginas', `${p}.tsx`)]));
entradas.estilos = path.join(RAIZ, 'components/portal/estilos.css');

// El peso de la app no entra aqui. Si algo intenta traerlo, el build falla: es lo que evita que un
// import descuidado devuelva el portal a los 5 MB sin que nadie se entere.
const sinApp = {
  name: 'sin-app',
  setup(b) {
    b.onResolve({ filter: /^\.\/presupuestos$/ }, (a) =>
      a.importer.endsWith('presupuestoPdf.web.ts') ? { path: path.join(RAIZ, 'lib/portal/eurPdf.ts') } : undefined);
    b.onResolve({ filter: /^(react-native|expo|expo-.*|@supabase\/.*)(\/.*)?$/ }, (a) => ({
      errors: [{ text: `Las paginas publicas no pueden importar "${a.path}" (desde ${path.relative(RAIZ, a.importer)})` }],
    }));
  },
};

rmSync(SALIDA, { recursive: true, force: true });
mkdirSync(ASSETS, { recursive: true });

const resultado = await build({
  entryPoints: entradas,
  outdir: ASSETS,
  bundle: true,
  splitting: true,
  format: 'esm',
  minify: true,
  metafile: true,
  legalComments: 'none',
  target: 'es2020',
  entryNames: '[name]-[hash]',
  chunkNames: 'c-[hash]',
  jsx: 'automatic',
  jsxImportSource: 'preact',
  alias: {
    react: 'preact/compat',
    'react-dom': 'preact/compat',
    'react-dom/client': 'preact/compat/client',
  },
  define: {
    'process.env.EXPO_PUBLIC_SUPABASE_URL': JSON.stringify(url),
    'process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY': JSON.stringify(clave),
  },
  plugins: [sinApp],
  logLevel: 'warning',
});

const salidas = resultado.metafile.outputs;
const publico = (fichero) => `/portal/assets/${path.basename(fichero)}`;
const buscar = (entrada) => Object.keys(salidas).find((f) => salidas[f].entryPoint && path.resolve(RAIZ, salidas[f].entryPoint) === path.resolve(entrada));

// Lo que la pagina importa de forma estatica se pide a la vez que ella: sin esto, cada trozo
// compartido seria un viaje mas por la red antes de pintar nada.
function estaticos(fichero, vistos = new Set()) {
  for (const imp of salidas[fichero]?.imports ?? []) {
    if (imp.kind !== 'import-statement' || vistos.has(imp.path)) continue;
    vistos.add(imp.path);
    estaticos(imp.path, vistos);
  }
  return [...vistos];
}

const estilos = Object.keys(salidas).find((f) => /^estilos-.*\.css$/.test(path.basename(f)));
const plantilla = readFileSync(path.join(RAIZ, 'components/portal/plantilla.html'), 'utf8');

function piezasDe(pagina) {
  const js = buscar(entradas[pagina]);
  // Los estilos comunes y, si la pagina trae los suyos (import './club.css'), tambien esos.
  const css = [estilos, salidas[js].cssBundle].filter(Boolean);
  return {
    SUPABASE: url,
    CSS: css.map((f) => `<link rel="stylesheet" href="${publico(f)}">`).join('\n'),
    PRECARGAS: estaticos(js).map((f) => `<link rel="modulepreload" href="${publico(f)}">`).join('\n'),
    JS: publico(js),
  };
}

for (const pagina of existentes) writeFileSync(path.join(SALIDA, `${pagina}.html`), paginaDeTodos(plantilla, piezasDe(pagina), pagina));

// Los negocios con web propia llevan ademas su HTML ya hecho: al compartir el enlace sale su nombre y
// su imagen, los buscadores leen sus servicios, y la pagina se ve antes de que llegue el JavaScript.
// Si la base de datos no contesta no se cae el despliegue: vale el HTML de todos (vercel.json).
async function websPropias() {
  try {
    // En local pueden salir de la copia (scripts/api-copia.mjs), con una migracion aun sin publicar.
    const res = await fetch(`${process.env.ESPEJO_BD || url}/rest/v1/rpc/webs_propias`, {
      method: 'POST', headers: { apikey: clave, 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (e) {
    console.warn(`[build-portal] Sin las webs propias (${e.message}): salen con el HTML de todos.`);
    return [];
  }
}

// La misma pagina que ve la gente, pintada aqui con React de verdad (react-dom/server).
async function pintor() {
  const fichero = path.join(RAIZ, 'node_modules/.cache/mecha/portada.cjs');
  await build({
    entryPoints: [path.join(RAIZ, 'components/portal/prerender.tsx')], outfile: fichero, bundle: true, platform: 'node', format: 'cjs',
    jsx: 'automatic', loader: { '.css': 'empty' }, define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'warning',
  });
  const requerir = createRequire(import.meta.url);
  delete requerir.cache[fichero];
  return requerir(fichero).pintar;
}

const webs = await websPropias();
if (webs.length) {
  const pintar = await pintor();
  for (const web of webs) {
    const carpeta = path.join(SALIDA, 'n', web.slug);
    mkdirSync(carpeta, { recursive: true });
    for (const pagina of existentes) writeFileSync(path.join(carpeta, `${pagina}.html`), paginaDeNegocio(plantilla, piezasDe(pagina), pagina, web, pintar(pagina, web)));
    writeFileSync(path.join(carpeta, 'manifest.webmanifest'), JSON.stringify(manifiesto(web)));
  }
}

console.log(`[build-portal] ${existentes.length} paginas en web/portal/ y ${webs.length} negocios con web propia`);
