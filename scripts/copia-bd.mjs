#!/usr/bin/env node
// Copia completa de produccion. Procedimiento: docs/RUNBOOK-COPIAS-Y-RESTAURACION.md
//
//   node scripts/copia-bd.mjs              Hace la copia del dia y borra las antiguas.
//   node scripts/copia-bd.mjs --sin-ficheros   Igual, sin bajar Storage.
//
// Con COPIA_FUERA=host:/ruta (la pone la unidad de systemd) deja ademas una segunda copia CIFRADA
// en otra maquina por ssh. La frase sale del llavero; sin frase no se manda nada.
//
// POR QUE EXISTE. Supabase Free no hace copias, y el historial de migraciones no reconstruye la
// BD: hay 406 versiones aplicadas y 123 ficheros, y el resto se aplico sin dejar rastro en el
// repo (H-3.3, H-BD.1). Esta copia es lo unico que permite levantar Mecha desde cero.
//
// `supabase db dump` no trae los crons, los buckets, las politicas de Storage, la publicacion
// de Realtime ni los triggers sobre auth.users. Sin ellos la BD restaurada arranca, pero no
// envia nada, no deja subir fotos y no crea perfiles al registrarse. Van en extras.sql.
//
// Y sobre todo, los permisos. Un proyecto nuevo de Supabase da EXECUTE a anon y authenticated al
// crear cada funcion, y el REVOKE ... FROM PUBLIC del dump no se lo quita: la copia, restaurada
// tal cual, reabria a anon las 391 funciones. Lo cazo la prueba de restauracion el 6 nov 2026.
// extras.sql fija el permiso exacto de cada funcion, tabla y secuencia.
//
// Se guarda fuera del repo: lleva datos personales, y el esquema entero no debe publicarse
// mientras el repo sea publico.

import { createClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { CLAVE, URL_BASE, hayCredencial } from './vigilantes/bd-comun.mjs';
import { RAIZ } from './vigilantes/nucleo.mjs';

export const CARPETA_COPIAS = path.join(os.homedir(), 'Documentos', 'mecha-copias-bd');
const COPIAS_A_CONSERVAR = 14;

// El CLI ejecuta pg_dump dentro de un contenedor. En Fedora no hay Docker: es Podman.
const SOCKET_PODMAN = `/run/user/${process.getuid?.() ?? 1000}/podman/podman.sock`;
export const ENTORNO_CLI = {
  ...process.env,
  SUPABASE_TELEMETRY_DISABLED: '1',
  ...(!process.env.DOCKER_HOST && existsSync(SOCKET_PODMAN) ? { DOCKER_HOST: `unix://${SOCKET_PODMAN}` } : {}),
};

function supabase(args) {
  return execFileSync('supabase', args, {
    cwd: RAIZ,
    env: ENTORNO_CLI,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 256 * 1024 * 1024,
  });
}

/**
 * Las filas de `supabase db query -o json`. Pura, para probarla.
 *
 * El formato de la CLI depende de quien la llama, y eso tuvo la copia diaria rota del 1 al 17 dic
 * 2026 sin que nadie lo viera: desde una sesion de agente responde con un sobre
 * `{ boundary, rows, warning }`, y desde systemd (sin terminal) con una tabla dibujada. Probada a
 * mano, la copia funcionaba; cada noche fallaba al leer los extras. Ahora se pide `-o json`, que
 * fuera de un agente da la lista de filas tal cual, y se aceptan las dos formas.
 */
export function filasDeSalida(salida) {
  const inicio = salida.search(/[[{]/);
  if (inicio < 0) throw new Error(`La CLI no ha devuelto JSON: ${salida.slice(0, 200)}`);
  const json = JSON.parse(salida.slice(inicio));
  if (Array.isArray(json)) return json;
  if (Array.isArray(json?.rows)) return json.rows;
  throw new Error('La CLI ha devuelto JSON sin filas.');
}

export function consultar(sql) {
  const tmp = path.join(os.tmpdir(), `copia-bd-${process.pid}.sql`);
  writeFileSync(tmp, sql);
  try {
    return filasDeSalida(supabase(['db', 'query', '--linked', '-o', 'json', '-f', tmp]));
  } finally {
    rmSync(tmp, { force: true });
  }
}

const literal = (v) => (v === null || v === undefined ? 'null' : `'${String(v).replaceAll("'", "''")}'`);

// Segun la version del CLI, `db dump` trae o no alguna de estas piezas: extras.sql tiene que
// poder aplicarse en los dos casos.
const siNoExiste = (sentencia) =>
  `do $extra$ begin ${sentencia}; exception when duplicate_object then null; end $extra$;`;

/** Lo que `db dump` se deja, como SQL que se puede volver a ejecutar. Pura, para probarla. */
export function extrasSql({ crons, publicacion, buckets, politicas, triggers, secretos, permisos }) {
  const partes = [
    '-- Lo que `supabase db dump` no trae. Va despues de esquema.sql.',
    '',
    '-- Crons',
    ...crons.map(
      (c) => `select cron.schedule(${literal(c.jobname)}, ${literal(c.schedule)}, $cron$${c.command}$cron$);`,
    ),
    '',
    '-- Realtime',
    ...publicacion.map((p) => siNoExiste(`alter publication supabase_realtime add table ${p.tabla}`)),
    '',
    '-- Buckets',
    ...buckets.map(
      (b) =>
        `insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ` +
        `(${literal(b.id)}, ${literal(b.name)}, ${b.public}, ${b.file_size_limit ?? 'null'}, ` +
        `${b.allowed_mime_types ? `array[${b.allowed_mime_types.map(literal).join(', ')}]` : 'null'}) ` +
        'on conflict (id) do nothing;',
    ),
    '',
    '-- Politicas de Storage',
    ...politicas.map((p) =>
      siNoExiste(
        `create policy ${JSON.stringify(p.policyname)} on storage.${p.tablename} as ${p.permissive} ` +
          `for ${p.cmd} to ${p.roles}` +
          `${p.qual ? ` using (${p.qual})` : ''}${p.with_check ? ` with check (${p.with_check})` : ''}`,
      ),
    ),
    '',
    '-- Triggers sobre auth y storage',
    ...triggers.map((t) => `${t.def.replace('CREATE TRIGGER', 'CREATE OR REPLACE TRIGGER')};`),
    '',
    '-- Permisos exactos de produccion. Lo ultimo, y no es opcional: ver la cabecera de copia-bd.mjs.',
    ...permisos.map((p) => p.sentencia),
    '',
    '-- Secretos del Vault: hay que volver a crearlos a mano. Aqui solo van los nombres.',
    ...secretos.map((s) => `-- ${s.name}`),
    '',
  ];
  return partes.join('\n');
}

// Una sentencia por objeto: quita lo que trae el proyecto nuevo y pone lo que hay en produccion.
const PERMISOS_SQL = `
  with objetos as (
    select 'function' as clase, format('%I.%I(%s)', s.nspname, p.proname, pg_get_function_identity_arguments(p.oid)) as nombre,
           coalesce(p.proacl, acldefault('f', p.proowner)) as acl, p.proowner as dueno
      from pg_proc p join pg_namespace s on s.oid = p.pronamespace
     where s.nspname = 'public' and p.prokind in ('f', 'p')
       and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
    union all
    select 'table', format('%I.%I', s.nspname, c.relname), coalesce(c.relacl, acldefault('r', c.relowner)), c.relowner
      from pg_class c join pg_namespace s on s.oid = c.relnamespace
     where s.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p')
    union all
    select 'sequence', format('%I.%I', s.nspname, c.relname), coalesce(c.relacl, acldefault('S', c.relowner)), c.relowner
      from pg_class c join pg_namespace s on s.oid = c.relnamespace
     where s.nspname = 'public' and c.relkind = 'S'
  ),
  concesiones as (
    select o.clase, o.nombre, case when a.grantee = 0 then 'public' else quote_ident(r.rolname) end as rol,
           string_agg(a.privilege_type, ', ' order by a.privilege_type) as privilegios
      from objetos o
     cross join lateral aclexplode(o.acl) a
      left join pg_roles r on r.oid = a.grantee
     where a.grantee <> o.dueno
     group by 1, 2, 3
  )
  select format('revoke all on %s %s from public, anon, authenticated, service_role;', o.clase, o.nombre) ||
         coalesce((select string_agg(format(' grant %s on %s %s to %s;', c.privilegios, c.clase, c.nombre, c.rol), '' order by c.rol)
                     from concesiones c where c.clase = o.clase and c.nombre = o.nombre), '') as sentencia
    from objetos o
   order by o.clase, o.nombre`;

function leerExtras() {
  return extrasSql({
    crons: consultar('select jobname, schedule, command from cron.job where active order by jobname'),
    publicacion: consultar(
      `select format('%I.%I', schemaname, tablename) as tabla from pg_publication_tables
        where pubname = 'supabase_realtime' order by 1`,
    ),
    buckets: consultar(
      'select id, name, public, file_size_limit, allowed_mime_types from storage.buckets order by id',
    ),
    politicas: consultar(
      `select tablename, policyname, permissive, cmd, array_to_string(roles, ', ') as roles, qual, with_check
         from pg_policies where schemaname = 'storage' order by tablename, policyname`,
    ),
    triggers: consultar(
      `select replace(pg_get_triggerdef(t.oid), 'EXECUTE FUNCTION ', 'EXECUTE FUNCTION public.') as def
         from pg_trigger t
         join pg_class c on c.oid = t.tgrelid
         join pg_namespace n on n.oid = c.relnamespace
         join pg_proc p on p.oid = t.tgfoid
         join pg_namespace pn on pn.oid = p.pronamespace
        where n.nspname in ('auth', 'storage') and not t.tgisinternal and pn.nspname = 'public'
        order by 1`,
    ),
    secretos: consultar('select name from vault.secrets order by name'),
    permisos: consultar(PERMISOS_SQL),
  });
}

async function bajarFicheros(carpeta) {
  const cliente = createClient(URL_BASE, CLAVE, { auth: { persistSession: false } });
  const { data: buckets, error } = await cliente.storage.listBuckets();
  if (error) throw new Error(`No se pueden listar los buckets: ${error.message}`);
  let total = 0;
  const recorrer = async (bucket, ruta) => {
    const { data: entradas, error: errorLista } = await cliente.storage.from(bucket).list(ruta, { limit: 1000 });
    if (errorLista) throw new Error(`No se puede listar ${bucket}/${ruta}: ${errorLista.message}`);
    for (const entrada of entradas) {
      const hija = ruta ? `${ruta}/${entrada.name}` : entrada.name;
      if (!entrada.id) {
        await recorrer(bucket, hija);
        continue;
      }
      const { data, error: errorBajada } = await cliente.storage.from(bucket).download(hija);
      if (errorBajada) throw new Error(`No se puede bajar ${bucket}/${hija}: ${errorBajada.message}`);
      const destino = path.join(carpeta, 'ficheros', bucket, hija);
      mkdirSync(path.dirname(destino), { recursive: true, mode: 0o700 });
      writeFileSync(destino, Buffer.from(await data.arrayBuffer()), { mode: 0o600 });
      total += 1;
    }
  };
  for (const { name } of buckets) await recorrer(name, '');
  return total;
}

function ficherosDe(carpeta, base = carpeta) {
  return readdirSync(carpeta, { withFileTypes: true }).flatMap((e) => {
    const ruta = path.join(carpeta, e.name);
    return e.isDirectory() ? ficherosDe(ruta, base) : [path.relative(base, ruta)];
  });
}

function escribirSumas(carpeta) {
  const lineas = ficherosDe(carpeta)
    .filter((f) => f !== 'SHA256SUMS')
    .sort()
    .map((f) => `${createHash('sha256').update(readFileSync(path.join(carpeta, f))).digest('hex')}  ${f}`);
  writeFileSync(path.join(carpeta, 'SHA256SUMS'), `${lineas.join('\n')}\n`, { mode: 0o600 });
}

// ---------------------------------------------------------------------------
// La segunda copia, fuera de este ordenador (17 dic 2026)
// ---------------------------------------------------------------------------
// Las copias solo vivian en el portatil: si se pierde, se lo roban o se rompe el disco, se van con
// el. Esta lleva cada copia, en un solo paquete cifrado con gpg (AES256), a otra maquina por ssh, y
// comprueba con sha256 que ha llegado entera. Lleva datos personales: SOLO sale cifrada. La frase es
// de Carlos y vive en el llavero (secret-tool); si no esta, no se manda nada y queda apuntado.

const FRASES_DEL_LLAVERO = [
  ['servicio', 'mecha-copias', 'clave', 'frase'],
  ['servicio', 'casa-copias', 'clave', 'frase'],
];
const COPIAS_FUERA = 30;

/** `host:/ruta` -> { host, ruta }, o null. Pura, para probarla. Va dentro de una orden de ssh: sin comillas ni metacaracteres. */
export function destinoFuera(valor) {
  const m = /^([A-Za-z0-9][A-Za-z0-9._@-]*):(\/[A-Za-z0-9._/-]+)$/.exec(valor ?? '');
  if (!m || m[2].split('/').includes('..')) return null;
  return { host: m[1], ruta: m[2].replace(/\/+$/, '') || '/' };
}

function fraseDelLlavero() {
  for (const atributos of FRASES_DEL_LLAVERO) {
    try {
      const frase = execFileSync('secret-tool', ['lookup', ...atributos], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        timeout: 10_000,
      }).replace(/\n$/, '');
      if (frase) return frase;
    } catch {}
  }
  return null;
}

/**
 * Empaqueta la copia de `fecha`, la cifra y la deja en `destino`. Devuelve el resultado en una
 * frase; lanza si algo falla con la frase ya puesta, que es cuando hay que avisar.
 */
export function llevarFuera(fecha, { destino, frase, carpeta = CARPETA_COPIAS, conservar = COPIAS_FUERA } = {}) {
  if (!destino) return 'no configurada';
  if (!frase) return 'sin frase en el llavero: no se ha mandado nada';
  const paquete = path.join(carpeta, `.${fecha}.tar.zst`);
  const cifrado = `${paquete}.gpg`;
  const nombre = `mecha-${fecha}.tar.zst.gpg`;
  const ssh = (orden, stdin = 'ignore') =>
    execFileSync('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=20', destino.host, orden], {
      encoding: 'utf8',
      stdio: [stdin, 'pipe', 'pipe'],
      timeout: 20 * 60_000,
    });
  try {
    execFileSync('tar', ['--zstd', '-cf', paquete, '-C', carpeta, fecha], { stdio: ['ignore', 'ignore', 'pipe'] });
    execFileSync(
      'gpg',
      ['--batch', '--yes', '--quiet', '--pinentry-mode', 'loopback', '--passphrase-fd', '0',
        '--symmetric', '--cipher-algo', 'AES256', '-o', cifrado, paquete],
      { input: `${frase}\n`, stdio: ['pipe', 'ignore', 'pipe'] },
    );
    const huella = createHash('sha256').update(readFileSync(cifrado)).digest('hex');
    const fd = openSync(cifrado, 'r');
    try {
      ssh(`umask 077; mkdir -p '${destino.ruta}' && cat > '${destino.ruta}/${nombre}.parcial'`, fd);
    } finally {
      closeSync(fd);
    }
    const alli = ssh(`sha256sum '${destino.ruta}/${nombre}.parcial'`).split(/\s/)[0];
    if (alli !== huella) throw new Error(`la copia de ${destino.host} no coincide (sha256 ${alli.slice(0, 12)} frente a ${huella.slice(0, 12)})`);
    ssh(
      `cd '${destino.ruta}' && mv '${nombre}.parcial' '${nombre}' && ` +
        `ls -1 mecha-????-??-??.tar.zst.gpg | head -n -${conservar} | xargs -r rm -f`,
    );
    const mb = (statSync(cifrado).size / 1e6).toFixed(1);
    return `bien: ${nombre} (${mb} MB) en ${destino.host}:${destino.ruta}`;
  } finally {
    rmSync(paquete, { force: true });
    rmSync(cifrado, { force: true });
  }
}

/** Las copias que sobran, de la mas antigua a la mas nueva. Pura, para probarla. */
export function copiasQueSobran(nombres, conservar = COPIAS_A_CONSERVAR) {
  const fechas = nombres.filter((n) => /^\d{4}-\d{2}-\d{2}$/.test(n)).sort();
  return fechas.slice(0, Math.max(0, fechas.length - conservar));
}

async function main() {
  if (!hayCredencial()) throw new Error('Faltan EXPO_PUBLIC_SUPABASE_URL y SUPABASE_SECRET_KEY en .env.');
  const sinFicheros = process.argv.includes('--sin-ficheros');
  const fecha = new Date().toISOString().slice(0, 10);
  const carpeta = path.join(CARPETA_COPIAS, fecha);
  mkdirSync(carpeta, { recursive: true, mode: 0o700 });

  const dump = (nombre, ...args) => {
    supabase(['db', 'dump', '--linked', '-f', path.join(carpeta, nombre), ...args]);
    if (statSync(path.join(carpeta, nombre)).size === 0) throw new Error(`${nombre} ha salido vacio`);
    console.log(`  ${nombre}`);
  };

  console.log(`Copia en ${carpeta}`);
  dump('esquema.sql');
  dump('esquema-auth.sql', '--schema', 'auth');
  dump('roles.sql', '--role-only');
  dump('datos-public.sql', '--data-only', '--use-copy', '--schema', 'public');
  dump('datos-auth.sql', '--data-only', '--use-copy', '--schema', 'auth');
  dump('historial-migraciones.sql', '--data-only', '--use-copy', '--schema', 'supabase_migrations');
  writeFileSync(path.join(carpeta, 'extras.sql'), leerExtras(), { mode: 0o600 });
  console.log('  extras.sql');
  if (!sinFicheros) console.log(`  ficheros/ (${await bajarFicheros(carpeta)})`);
  escribirSumas(carpeta);

  for (const vieja of copiasQueSobran(readdirSync(CARPETA_COPIAS))) {
    rmSync(path.join(CARPETA_COPIAS, vieja), { recursive: true, force: true });
    console.log(`  borrada la copia de ${vieja}`);
  }
  console.log('Hecho.');
  return fecha;
}

/**
 * Deja el resultado en .ultima.json (oculto: el runbook elige la copia con `ls | tail -1`) y, si
 * algo ha fallado, lo dice en el escritorio. La copia estuvo fallando 17 noches seguidas y solo lo
 * sabia el diario de systemd, que no lee nadie: un fallo que no avisa es una copia que no existe.
 */
function apuntar(estado) {
  const ahora = new Date();
  try {
    mkdirSync(CARPETA_COPIAS, { recursive: true, mode: 0o700 });
    writeFileSync(
      path.join(CARPETA_COPIAS, '.ultima.json'),
      `${JSON.stringify({ fecha: ahora.toISOString().slice(0, 10), hora: ahora.toTimeString().slice(0, 8), ...estado })}\n`,
      { mode: 0o600 },
    );
  } catch {}
}

function avisar(titulo, detalle) {
  try {
    execFileSync('notify-send', ['-u', 'critical', '-a', 'Mecha', titulo, String(detalle).slice(0, 300)], {
      stdio: 'ignore',
      timeout: 5000,
    });
  } catch {}
}

const motivoDe = (e) => String(e.stderr || e.message).trim();

if (process.argv[1]?.endsWith('copia-bd.mjs')) {
  let fecha;
  try {
    fecha = await main();
  } catch (e) {
    console.error(`\nLa copia ha fallado: ${motivoDe(e)}\n`);
    apuntar({ resultado: 'falló', detalle: motivoDe(e) });
    avisar('La copia de la base de datos de Mecha ha fallado', motivoDe(e));
    process.exit(1);
  }
  const valor = process.env.COPIA_FUERA;
  const destino = destinoFuera(valor);
  let fuera;
  try {
    if (valor && !destino) throw new Error(`COPIA_FUERA no tiene la forma host:/ruta («${valor}»)`);
    fuera = llevarFuera(fecha, { destino, frase: destino ? fraseDelLlavero() : null });
    console.log(`Fuera: ${fuera}`);
  } catch (e) {
    fuera = `falló: ${motivoDe(e)}`;
    console.error(`\nLa copia esta bien aqui, pero no ha llegado fuera: ${motivoDe(e)}\n`);
    avisar('La copia de Mecha no ha llegado a la otra maquina', motivoDe(e));
  }
  apuntar({ resultado: 'bien', detalle: 'Copia completa.', fuera });
  if (fuera.startsWith('falló')) process.exit(1);
}
