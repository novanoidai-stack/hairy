#!/usr/bin/env node
// La API de Supabase sobre la copia restaurada, para probar una migracion con la web y el programa de
// verdad sin tocar produccion.
//
//   1. CONSERVAR_CONTENEDOR=1 node scripts/restaurar-bd-prueba.mjs      la copia (unos 4 minutos)
//   2. aplicar en ella la migracion que se quiera probar
//   3. node scripts/api-copia.mjs                                       esto: http://localhost:54321
//   4. ESPEJO_BD=http://localhost:54321 node scripts/serve-web.mjs      la web, contra la copia
//
// PostgREST y GoTrue son los de Supabase; lo demas (ficheros, captcha) se imita aqui. La copia lleva
// datos reales: se queda en este ordenador, no llama a nadie (ni tareas programadas ni avisos salientes)
// y se borra al terminar con `podman rm -f mecha-restauracion-prueba`.
//
// Para entrar en el programa: con la clave de servicio local se crea un usuario o se le cambia la
// contrasena (POST /auth/v1/admin/users con la cabecera `apikey: copia-servicio`).

import { execFile, execFileSync, spawn } from 'node:child_process';
import { createHmac, randomInt, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { promisify } from 'node:util';

const COPIA = 'mecha-restauracion-prueba';
const POSTGREST = 'public.ecr.aws/supabase/postgrest:v16.2';
const GOTRUE = 'public.ecr.aws/supabase/gotrue:v2.196.0';
const PUERTOS = { api: 54321, bd: 54329, rest: 54398, auth: 54399 };
const SECRETO = 'copia-local-solo-para-pruebas-en-este-ordenador';
const PRODUCCION = 'https://vtrggiogjrhqtwbhbgia.supabase.co';
const FICHEROS = path.join(process.env.TMPDIR || tmpdir(), 'mecha-api-copia');

const podman = (...args) => execFileSync('podman', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const psql = (sql) => execFileSync('podman', ['exec', '-i', COPIA, 'psql', '-U', 'supabase_admin', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qAt'], { input: sql, encoding: 'utf8' }).trim();

const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
function jwt(role) {
  const cuerpo = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ role, iss: 'copia', exp: Math.floor(Date.now() / 1000) + 86400 })}`;
  return `${cuerpo}.${createHmac('sha256', SECRETO).update(cuerpo).digest('base64url')}`;
}

function prepararCopia() {
  const versiones = podman('run', '--rm', '--entrypoint', 'ls', GOTRUE, '/usr/local/etc/auth/migrations')
    .split('\n').map((f) => /^(\d+)_/.exec(f)?.[1]).filter(Boolean);
  psql(`
    -- Que la copia no llame a nadie: ni tareas programadas ni peticiones salientes desde triggers.
    update cron.job set active = false;
    create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}',
      headers jsonb default '{"Content-Type": "application/json"}', timeout_milliseconds integer default 5000)
      returns bigint language sql as 'select 0::bigint';
    alter role authenticator with login password 'copia';
    alter role supabase_auth_admin with login password 'copia';
    -- El esquema de acceso ya viene entero de produccion: que GoTrue no intente montarlo otra vez.
    insert into auth.schema_migrations(version) values ${versiones.map((v) => `('${v}')`).join(',')} on conflict do nothing;
    grant usage on schema public to anon, authenticated, service_role;
    notify pgrst, 'reload schema';`);
}

// La copia no tiene puertos abiertos: cada conexion entra en su red desde aqui.
function abrirTunel() {
  // Con nsenter y no con `podman exec`: podman guarda cada ejecucion y, a las miles, tarda dos segundos en abrir otra.
  const pid = podman('inspect', COPIA, '--format', '{{.State.Pid}}').trim();
  const tunel = net.createServer((s) => {
    const p = spawn('nsenter', ['-t', pid, '-U', '--preserve-credentials', '-m', '-n', 'nc', '127.0.0.1', '5432'], { stdio: ['pipe', 'pipe', 'ignore'] });
    s.pipe(p.stdin);
    p.stdout.pipe(s);
    const fin = () => { s.destroy(); p.kill(); };
    s.on('close', fin); s.on('error', fin); p.on('exit', fin); p.stdin.on('error', fin);
  });
  return new Promise((listo) => tunel.listen(PUERTOS.bd, '127.0.0.1', listo));
}

// Sin bloquear: GoTrue se conecta nada mas nacer, y el tunel es este mismo proceso.
async function arrancarServicios() {
  for (const n of ['mecha-copia-rest', 'mecha-copia-auth']) podman('rm', '-f', '--ignore', n);
  const con = (nombre, imagen, entorno) => promisify(execFile)('podman', ['run', '-d', '--name', nombre, '--network', 'host', ...Object.entries(entorno).flatMap(([k, v]) => ['-e', `${k}=${v}`]), imagen]);
  await con('mecha-copia-rest', POSTGREST, {
    PGRST_DB_URI: `postgres://authenticator:copia@127.0.0.1:${PUERTOS.bd}/postgres`, PGRST_DB_SCHEMAS: 'public',
    PGRST_DB_EXTRA_SEARCH_PATH: 'public,extensions', PGRST_DB_ANON_ROLE: 'anon', PGRST_JWT_SECRET: SECRETO,
    PGRST_SERVER_HOST: '127.0.0.1', PGRST_SERVER_PORT: PUERTOS.rest, PGRST_DB_MAX_ROWS: 1000,
  });
  await con('mecha-copia-auth', GOTRUE, {
    GOTRUE_DB_DRIVER: 'postgres', GOTRUE_DB_DATABASE_URL: `postgres://supabase_auth_admin:copia@127.0.0.1:${PUERTOS.bd}/postgres`,
    API_EXTERNAL_URL: `http://localhost:${PUERTOS.api}`, GOTRUE_API_HOST: '127.0.0.1', GOTRUE_API_PORT: PUERTOS.auth,
    GOTRUE_SITE_URL: 'http://localhost:8080', GOTRUE_URI_ALLOW_LIST: 'http://**', GOTRUE_JWT_SECRET: SECRETO, GOTRUE_JWT_EXP: 86400,
    GOTRUE_JWT_AUD: 'authenticated', GOTRUE_JWT_DEFAULT_GROUP_NAME: 'authenticated', GOTRUE_JWT_ADMIN_ROLES: 'service_role',
    GOTRUE_EXTERNAL_EMAIL_ENABLED: true, GOTRUE_MAILER_AUTOCONFIRM: true, GOTRUE_RATE_LIMIT_TOKEN_REFRESH: 10000,
  });
}

const CORS = {
  'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*, authorization', 'Access-Control-Allow-Methods': '*',
  'Access-Control-Expose-Headers': '*', 'Access-Control-Max-Age': '600',
};

function leerCuerpo(req) {
  return new Promise((listo) => {
    const trozos = [];
    req.on('data', (t) => trozos.push(t));
    req.on('end', () => listo(Buffer.concat(trozos)));
  });
}

async function funcion(nombre) {
  if (nombre === 'validate-captcha') {
    return [200, { ok: true, captcha_token: psql(`insert into public.captcha_tokens (contexto) values ('general') returning id;`) }];
  }
  if (nombre === 'notificar-bandeja' || nombre === 'notificar-solicitud') return [200, { ok: true }];
  return [503, { error: `${nombre} no esta en la copia` }];
}

async function atender(req, res) {
  const responder = (estado, cuerpo, tipo = 'application/json') => {
    res.writeHead(estado, { ...CORS, 'Content-Type': tipo });
    res.end(Buffer.isBuffer(cuerpo) ? cuerpo : JSON.stringify(cuerpo));
  };
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); res.end(); return; }
  const [ruta] = req.url.split('?');
  const cuerpo = await leerCuerpo(req);

  if (ruta.startsWith('/functions/v1/')) { responder(...await funcion(ruta.split('/')[3])); return; }

  if (ruta.startsWith('/storage/v1/object/')) {
    const trozos = decodeURIComponent(ruta.slice('/storage/v1/object/'.length)).replace(/^(public|authenticated)\//, '');
    const fichero = path.join(FICHEROS, trozos.replace(/\.\./g, ''));
    if (req.method === 'GET' || req.method === 'HEAD') {
      if (existsSync(fichero)) { responder(200, readFileSync(fichero), readFileSync(`${fichero}.tipo`, 'utf8')); return; }
      res.writeHead(302, { ...CORS, Location: `${PRODUCCION}${req.url}` }); res.end(); return;
    }
    if (req.method === 'DELETE') { responder(200, []); return; }
    let datos = cuerpo;
    let tipo = req.headers['content-type'] || 'application/octet-stream';
    const frontera = tipo.startsWith('multipart/form-data') ? tipo.split('boundary=')[1] : null;
    if (frontera) {
      // El fichero es el trozo que lleva `filename`; supabase-js manda ademas cacheControl.
      const texto = cuerpo.toString('latin1');
      const parte = texto.split(`--${frontera}`).find((p) => /filename=/.test(p)) ?? texto.split(`--${frontera}`).find((p) => /Content-Type/i.test(p));
      const corte = parte.indexOf('\r\n\r\n');
      tipo = /Content-Type: ([^\r\n]+)/i.exec(parte)?.[1] ?? 'application/octet-stream';
      datos = Buffer.from(parte.slice(corte + 4, -2), 'latin1');
    }
    mkdirSync(path.dirname(fichero), { recursive: true });
    writeFileSync(fichero, datos);
    writeFileSync(`${fichero}.tipo`, tipo);
    responder(200, { Key: trozos, Id: randomUUID() });
    return;
  }

  const destino = ruta.startsWith('/rest/v1') ? [PUERTOS.rest, req.url.slice('/rest/v1'.length) || '/']
    : ruta.startsWith('/auth/v1') ? [PUERTOS.auth, req.url.slice('/auth/v1'.length)] : null;
  if (!destino) { responder(404, { error: 'no esta en la copia' }); return; }

  const headers = { ...req.headers, host: `127.0.0.1:${destino[0]}` };
  // Las claves nuevas de Supabase no son un JWT: es la pasarela la que las cambia por uno.
  const testigo = /^Bearer (.+)$/.exec(headers.authorization || '')?.[1] ?? '';
  if (testigo.split('.').length !== 3) delete headers.authorization;
  if (headers.apikey === 'copia-servicio' && !headers.authorization) headers.authorization = `Bearer ${jwt('service_role')}`;
  // Cada peticion llega de una IP distinta: los limites por IP no son lo que se prueba con esto.
  headers['x-forwarded-for'] = req.headers['x-prueba-ip'] || `10.${randomInt(255)}.${randomInt(255)}.${randomInt(255)}`;
  delete headers['accept-encoding'];
  const p = http.request({ host: '127.0.0.1', port: destino[0], path: destino[1], method: req.method, headers }, async (r) => {
    // Las fotos se guardan con la direccion de produccion: aqui se piden a la copia, que si no las tiene
    // manda a produccion.
    const texto = (await leerCuerpo(r)).toString('utf8').replaceAll(`${PRODUCCION}/storage/`, `http://localhost:${PUERTOS.api}/storage/`);
    const suyas = Object.entries(r.headers).filter(([k]) => !/^(content-length|transfer-encoding|access-control-)/.test(k));
    res.writeHead(r.statusCode, { ...Object.fromEntries(suyas), ...CORS });
    res.end(texto);
  });
  p.on('error', (e) => responder(502, { error: e.message }));
  p.end(cuerpo);
}

async function esperar(puerto, ruta) {
  for (let i = 0; i < 60; i++) {
    const vivo = await fetch(`http://127.0.0.1:${puerto}${ruta}`).then((r) => r.status < 500, () => false);
    if (vivo) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`El servicio del puerto ${puerto} no contesta. Mira: podman logs mecha-copia-rest / mecha-copia-auth`);
}

function cerrar() {
  for (const n of ['mecha-copia-rest', 'mecha-copia-auth']) podman('rm', '-f', '--ignore', n);
  process.exit(0);
}

prepararCopia();
await abrirTunel();
await arrancarServicios();
process.on('SIGINT', cerrar);
process.on('SIGTERM', cerrar);
await esperar(PUERTOS.rest, '/');
await esperar(PUERTOS.auth, '/health');
http.createServer((req, res) => atender(req, res).catch((e) => { res.writeHead(500, { ...CORS, 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: e.message })); }))
  .listen(PUERTOS.api, '127.0.0.1', () => console.log(`La API de la copia escucha en http://localhost:${PUERTOS.api}`));
