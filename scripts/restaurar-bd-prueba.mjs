#!/usr/bin/env node
// Prueba de restauracion. Una copia que nadie ha restaurado no es una copia.
//
//   node scripts/restaurar-bd-prueba.mjs              Prueba la copia mas reciente.
//   node scripts/restaurar-bd-prueba.mjs 2026-11-06   Prueba la de esa fecha.
//
// Levanta un Postgres de Supabase desechable en este ordenador, carga la copia y compara su
// huella con la de produccion: tablas, columnas, funciones (con su codigo), politicas, triggers,
// indices, permisos, crons y filas. Solo lee de produccion. El contenedor se borra al acabar.

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { CARPETA_COPIAS, consultar } from './copia-bd.mjs';

const IMAGEN = 'public.ecr.aws/supabase/postgres:17.6.1.167';
const CONTENEDOR = 'mecha-restauracion-prueba';
const CLAVE_LOCAL = 'solo-para-esta-prueba';

// Una consulta por concepto, igual en los dos lados.
export const HUELLA = {
  tablas: `select count(*)::text as n, md5(coalesce(string_agg(c.relname, ',' order by c.relname), '')) as h
             from pg_class c join pg_namespace s on s.oid = c.relnamespace
            where s.nspname = 'public' and c.relkind = 'r'`,
  columnas: `select count(*)::text as n, md5(coalesce(string_agg(table_name || '.' || column_name || ':' || data_type || ':' || is_nullable, ',' order by table_name, column_name), '')) as h
               from information_schema.columns where table_schema = 'public'`,
  funciones: `select count(*)::text as n, md5(coalesce(string_agg(p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' || md5(p.prosrc), ',' order by p.proname, pg_get_function_identity_arguments(p.oid)), '')) as h
                from pg_proc p join pg_namespace s on s.oid = p.pronamespace
               where s.nspname = 'public'
                 and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')`,
  // Sin el prefijo de esquema: el texto de la politica depende del search_path de cada sesion.
  politicas: `select count(*)::text as n, md5(coalesce(string_agg(tablename || '.' || policyname || ':' || cmd || ':' || regexp_replace(coalesce(qual, '') || ':' || coalesce(with_check, ''), '(public|extensions|auth)\\.', '', 'g'), ',' order by tablename, policyname), '')) as h
                from pg_policies where schemaname = 'public'`,
  politicas_storage: `select count(*)::text as n, md5(coalesce(string_agg(tablename || '.' || policyname || ':' || cmd, ',' order by tablename, policyname), '')) as h
                from pg_policies where schemaname = 'storage'`,
  triggers: `select count(*)::text as n, md5(coalesce(string_agg(c.relname || '.' || t.tgname, ',' order by c.relname, t.tgname), '')) as h
               from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace s on s.oid = c.relnamespace
              where s.nspname = 'public' and not t.tgisinternal`,
  indices: `select count(*)::text as n, md5(coalesce(string_agg(indexname, ',' order by indexname), '')) as h
              from pg_indexes where schemaname = 'public'`,
  permisos_funciones: `select count(*) filter (where a)::text as n, md5(coalesce(string_agg(x || ':' || a::text, ',' order by x), '')) as h from (
                         select p.oid::regprocedure::text as x, has_function_privilege('anon', p.oid, 'execute') as a
                           from pg_proc p join pg_namespace s on s.oid = p.pronamespace
                          where s.nspname = 'public'
                            and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')) q`,
  crons: `select count(*)::text as n, md5(coalesce(string_agg(jobname || ':' || schedule, ',' order by jobname), '')) as h
            from cron.job where active`,
  realtime: `select count(*)::text as n, md5(coalesce(string_agg(tablename, ',' order by tablename), '')) as h
               from pg_publication_tables where pubname = 'supabase_realtime'`,
  buckets: `select count(*)::text as n, md5(coalesce(string_agg(id, ',' order by id), '')) as h from storage.buckets`,
  triggers_auth: `select count(*)::text as n, md5(coalesce(string_agg(t.tgname, ',' order by t.tgname), '')) as h
                    from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace s on s.oid = c.relnamespace
                    join pg_proc p on p.oid = t.tgfoid join pg_namespace ps on ps.oid = p.pronamespace
                   where s.nspname in ('auth', 'storage') and not t.tgisinternal and ps.nspname = 'public'`,
  filas_clientes: `select count(*)::text as n, '' as h from public.clientes`,
  filas_citas: `select count(*)::text as n, '' as h from public.citas`,
  filas_cobros: `select count(*)::text as n, '' as h from public.cobros`,
  filas_tickets: `select count(*)::text as n, '' as h from public.tickets_verifactu`,
  filas_usuarios: `select count(*)::text as n, '' as h from auth.users`,
};

// En un proyecto real estas tablas las crea el servicio de Storage. Aqui solo corre Postgres:
// sin ellas no se podrian comprobar los buckets ni las politicas.
const STORAGE_DE_PRUEBA = `
  create schema if not exists storage;
  create table if not exists storage.buckets (
    id text primary key, name text not null, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[]);
  create table if not exists storage.objects (
    id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, owner_id text,
    metadata jsonb, created_at timestamptz default now());
  alter table storage.objects enable row level security;
  create or replace function storage.foldername(name text) returns text[]
    language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  create or replace function storage.filename(name text) returns text
    language sql immutable as $$ select (string_to_array(name, '/'))[array_length(string_to_array(name, '/'), 1)] $$;
  create or replace function storage.extension(name text) returns text
    language sql immutable as $$ select reverse(split_part(reverse(name), '.', 1)) $$;
`;

const podman = (...args) => execFileSync('podman', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });

function psqlLocal(sql) {
  return podman('exec', '-e', `PGPASSWORD=${CLAVE_LOCAL}`, CONTENEDOR, 'psql', '-h', '127.0.0.1', '-U', 'supabase_admin', '-d', 'postgres', '-At', '-F', '|', '-c', sql).trim();
}

// Errores que no son un fallo: lo que ya trae la imagen, y las tablas que en un proyecto real
// llegan de otro servicio.
// handle_new_user: esquema-auth.sql va antes que public; el trigger lo crea extras.sql, y la
// huella triggers_auth comprueba que asi es.
const ERRORES_ESPERADOS = /already exists|already member of publication|multiple primary keys|handle_new_user/;

/** Carga un fichero y devuelve los errores que no se esperan: uno oculto daria un verde falso. */
function cargar(carpeta, nombre) {
  const fuente = path.join(carpeta, nombre);
  if (!existsSync(fuente)) throw new Error(`Falta ${nombre} en la copia`);
  podman('cp', fuente, `${CONTENEDOR}:/tmp/${nombre}`);
  const salida = podman('exec', '-e', `PGPASSWORD=${CLAVE_LOCAL}`, CONTENEDOR, 'sh', '-c',
    `psql -h 127.0.0.1 -U supabase_admin -d postgres -q -f /tmp/${nombre} 2>&1 | grep -E 'ERROR|FATAL' || true`);
  return salida.split('\n').filter((l) => l && !ERRORES_ESPERADOS.test(l));
}

function esperarArranque() {
  for (let i = 0; i < 60; i += 1) {
    try {
      if (psqlLocal('select 1') === '1') return;
    } catch {
      // Sigue arrancando.
    }
    execFileSync('sleep', ['1']);
  }
  throw new Error('El Postgres de prueba no ha arrancado en 60 segundos');
}

function borrarContenedor() {
  try {
    podman('rm', '-f', CONTENEDOR);
  } catch {
    // No existia.
  }
}

async function main() {
  const fecha = process.argv[2] || readdirSync(CARPETA_COPIAS).filter((n) => /^\d{4}-\d{2}-\d{2}$/.test(n)).sort().at(-1);
  if (!fecha) throw new Error(`No hay copias en ${CARPETA_COPIAS}`);
  const carpeta = path.join(CARPETA_COPIAS, fecha);
  console.log(`Prueba de restauracion de la copia del ${fecha}`);

  borrarContenedor();
  podman('run', '-d', '--name', CONTENEDOR, '-e', `POSTGRES_PASSWORD=${CLAVE_LOCAL}`, IMAGEN);
  try {
    esperarArranque();
    // Como en un proyecto nuevo de Supabase: los roles y extensiones de la plataforma ya estan.
    psqlLocal('create extension if not exists pg_cron; create extension if not exists pg_net;');
    // El auth de la imagen es mas viejo que el de produccion: lo sube GoTrue, que aqui no corre.
    psqlLocal('drop schema if exists auth cascade');
    const errores = [...cargar(carpeta, 'esquema-auth.sql'), ...cargar(carpeta, 'esquema.sql')];
    // Los datos van sin triggers: el orden de COPY no respeta las FK.
    psqlLocal("alter role supabase_admin set session_replication_role = 'replica'");
    errores.push(...cargar(carpeta, 'datos-auth.sql'), ...cargar(carpeta, 'datos-public.sql'));
    psqlLocal('alter role supabase_admin reset session_replication_role');
    psqlLocal(STORAGE_DE_PRUEBA);
    errores.push(...cargar(carpeta, 'extras.sql'));

    let diferencias = 0;
    for (const [concepto, sql] of Object.entries(HUELLA)) {
      const [prod] = consultar(sql);
      const [n, h] = psqlLocal(sql).split('|');
      const igual = prod.n === n && (prod.h || '') === (h || '');
      if (!igual) diferencias += 1;
      console.log(`${igual ? 'OK     ' : 'DISTINTO'} ${concepto}: produccion ${prod.n}, restaurada ${n}`);
    }
    // Las tareas programadas de la copia llaman a las funciones de verdad. Sin llave las rechazan, pero no tienen que ir.
    psqlLocal('update cron.job set active = false');
    for (const e of errores) console.log(`ERROR    ${e.slice(0, 180)}`);
    const bien = diferencias === 0 && errores.length === 0;
    console.log(bien ? '\nLa copia restaura igual que produccion.' : `\n${diferencias} diferencias, ${errores.length} errores.`);
    process.exitCode = bien ? 0 : 1;
  } finally {
    if (!process.env.CONSERVAR_CONTENEDOR) borrarContenedor();
  }
}

if (process.argv[1]?.endsWith('restaurar-bd-prueba.mjs')) {
  await main().catch((e) => {
    console.error(`\nLa restauracion ha fallado: ${e.message}\n`);
    borrarContenedor();
    process.exit(1);
  });
}
