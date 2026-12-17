// El informe de cada manana: un mensaje de Telegram con lo que ha pasado en Mecha desde ayer.
//
//   node scripts/informe-matinal.mjs             lo manda
//   node scripts/informe-matinal.mjs --simular   lo ensena y no manda nada
//
// Lo instala scripts/instalar-informe-matinal.sh (temporizador de usuario, 08:30). Solo cuenta:
// no viaja ningun nombre, telefono ni correo. Y lo que no ha podido mirar lo dice: un informe que
// calla una parte parece un informe en verde.
//
// Lee la base de datos con la CLI de Supabase ya enlazada (la misma puerta que la copia diaria) y
// el estado de GitHub con `gh`. No guarda ninguna clave: el token de Telegram lo lee
// `claude-telegram` del llavero.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { CARPETA_COPIAS, consultar } from './copia-bd.mjs';
import { RAIZ } from './vigilantes/nucleo.mjs';

const ZONA = 'Europe/Madrid';
/** Los que tienen que estar bien en master para decir que produccion esta bien. */
const FLUJOS = ['CI', 'Canario', 'Seguridad', 'Vigilancia de la base de datos'];
/** El canario corre cada hora: con mas de esto sin pasar, nadie esta mirando produccion. */
const CANARIO_MUDO_H = 26;

export const SQL_INFORME = `
with clasif as (
  select p.negocio_id, coalesce(c.tipo, 'real') as tipo
    from (select distinct negocio_id from public.profiles where negocio_id is not null) p
    left join public.negocio_clasificacion c on c.negocio_id = p.negocio_id
), reales as (
  select negocio_id from clasif where tipo = 'real'
), hoy as (
  select (date_trunc('day', now() at time zone '${ZONA}') at time zone '${ZONA}') as desde
), ultimas as (
  select distinct on (origen) id, origen, creado_en, bloqueantes, avisos
    from public.vigilancia_ejecuciones order by origen, creado_en desc
)
select jsonb_build_object(
  'salones', (select count(*) from reales),
  'citas_nuevas', (select count(*) from public.citas
                    where negocio_id in (select negocio_id from reales) and created_at > now() - interval '24 hours'),
  'citas_hoy', (select count(*) from public.citas, hoy
                 where negocio_id in (select negocio_id from reales)
                   and inicio >= hoy.desde and inicio < hoy.desde + interval '1 day'
                   and estado not in ('cancelada', 'no_presentada')),
  'errores', (select count(*) from public.errores_cliente
               where creado_en > now() - interval '24 hours' and estado = 'nuevo'
                 and (negocio_id is null or negocio_id in (select negocio_id from reales))),
  'leads_nuevos', (select count(*) from public.solicitudes
                    where created_at > now() - interval '24 hours' and es_prueba is not true),
  'leads_sin_contactar', (select count(*) from public.solicitudes where estado = 'nueva' and es_prueba is not true),
  'soporte_sin_leer', (select count(*) from public.soporte_mensajes
                        where leido_en is null and (negocio_id is null or negocio_id in (select negocio_id from reales))),
  'pruebas_caducan', (select count(*) from public.profiles
                       where role = 'owner' and suscripcion_estado = 'prueba'
                         and trial_ends_at between now() and now() + interval '7 days'
                         and negocio_id in (select negocio_id from reales)),
  'vigilancia', (select coalesce(jsonb_agg(jsonb_build_object(
                    'origen', u.origen, 'bloqueantes', u.bloqueantes,
                    'horas', round(extract(epoch from now() - u.creado_en) / 3600)::int,
                    'titulos', (select coalesce(jsonb_agg(t.titulo), '[]'::jsonb) from (
                                  select h.titulo from public.vigilancia_hallazgos h
                                   where h.ejecucion_id = u.id and h.nivel = 'bloqueante'
                                   order by h.titulo limit 3) t))), '[]'::jsonb)
                   from ultimas u)
) as informe;`;

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

/** El ultimo resultado de cada flujo de master. `runs` viene de `gh run list --json ...`. */
export function estadoDeFlujos(runs, flujos = FLUJOS) {
  return flujos.map((nombre) => {
    const ultimo = runs
      .filter((r) => r.name === nombre && r.status === 'completed' && r.conclusion !== 'cancelled')
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
    return { nombre, conclusion: ultimo?.conclusion ?? null };
  });
}

/**
 * De los datos al texto. Pura, para probarla. Cada parte puede venir como `{ fallo: 'motivo' }`
 * y entonces se dice que no se ha podido mirar.
 *   bd      la fila de SQL_INFORME
 *   flujos  [{ nombre, conclusion }]
 *   copia   el contenido de .ultima.json
 */
export function redactar({ bd, flujos, copia, ahora = new Date() }) {
  const mirar = [];
  const ciego = [];
  const dia = new Intl.DateTimeFormat('es-ES', { timeZone: ZONA, weekday: 'short', day: 'numeric', month: 'short' }).format(ahora);
  const fechaDe = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONA }).format(d);

  // La copia de anoche.
  let lineaCopia;
  if (!copia || copia.fallo) {
    ciego.push(`la copia de la base de datos (${copia?.fallo ?? 'sin datos'})`);
    lineaCopia = 'Copia: no he podido mirarla';
  } else {
    const ayer = fechaDe(new Date(ahora.getTime() - 24 * 3600 * 1000));
    const reciente = copia.fecha === fechaDe(ahora) || copia.fecha === ayer;
    lineaCopia = `Copia: ${copia.resultado} (${copia.fecha} ${String(copia.hora ?? '').slice(0, 5)})`;
    if (copia.resultado !== 'bien') mirar.push(`La copia de la base de datos ha fallado: ${copia.detalle ?? 'sin detalle'}`);
    else if (!reciente) mirar.push(`La última copia de la base de datos es del ${copia.fecha}`);
    if (copia.fuera && !/^(enviada|bien|ok)/i.test(copia.fuera)) mirar.push(`Copia fuera del portátil: ${copia.fuera}`);
  }

  // GitHub.
  const bloqueantesDeBd = (!bd || bd.fallo ? [] : bd.vigilancia ?? []).find((v) => v.origen === 'bd')?.bloqueantes ?? 0;
  let lineaFlujos;
  if (!flujos || flujos.fallo) {
    ciego.push(`GitHub (${flujos?.fallo ?? 'sin datos'})`);
    lineaFlujos = 'GitHub: no he podido mirarlo';
  } else {
    lineaFlujos = flujos.map((f) => `${f.nombre} ${f.conclusion === 'success' ? 'bien' : f.conclusion ? 'FALLA' : 'sin datos'}`).join(' · ');
    for (const f of flujos) {
      // Si la vigilancia de la base de datos trae bloqueantes, ya se cuentan abajo con su motivo:
      // decirlo dos veces hace que parezcan dos problemas.
      const yaContado = f.nombre === 'Vigilancia de la base de datos' && bloqueantesDeBd > 0;
      if (f.conclusion && f.conclusion !== 'success' && !yaContado) mirar.push(`${f.nombre} está en rojo en GitHub`);
    }
  }

  // La base de datos.
  const lineasSalones = [];
  if (!bd || bd.fallo) {
    ciego.push(`la base de datos (${bd?.fallo ?? 'sin datos'})`);
  } else {
    lineasSalones.push(`${plural(bd.citas_nuevas, 'cita nueva', 'citas nuevas')} · ${bd.citas_hoy} para hoy`);
    lineasSalones.push(`${plural(bd.errores, 'error', 'errores')} · ${plural(bd.leads_nuevos, 'lead nuevo', 'leads nuevos')} · ${bd.soporte_sin_leer} de soporte sin leer`);
    if (bd.errores > 0) mirar.push(`${plural(bd.errores, 'error nuevo', 'errores nuevos')} en salones reales o en el portal (panel → Errores)`);
    if (bd.leads_sin_contactar > 0) mirar.push(`${plural(bd.leads_sin_contactar, 'lead', 'leads')} sin contactar (si son pruebas, márcalas en el panel)`);
    if (bd.soporte_sin_leer > 0) mirar.push(`${plural(bd.soporte_sin_leer, 'mensaje', 'mensajes')} de soporte sin leer`);
    if (bd.pruebas_caducan > 0) mirar.push(`${plural(bd.pruebas_caducan, 'prueba caduca', 'pruebas caducan')} esta semana`);
    for (const v of bd.vigilancia ?? []) {
      if (v.bloqueantes > 0) {
        const titulos = (v.titulos ?? []).join(' | ');
        mirar.push(`Vigilancia (${v.origen}): ${plural(v.bloqueantes, 'bloqueante', 'bloqueantes')}${titulos ? `. ${titulos}` : ''}`);
      }
      if (v.origen === 'canario' && v.horas > CANARIO_MUDO_H) mirar.push(`El canario lleva ${v.horas} h sin correr: nadie está mirando producción`);
    }
  }

  const partes = [`Mecha · ${dia}`, ''];
  if (!mirar.length && !ciego.length) partes.push('Todo en orden.');
  if (mirar.length) partes.push(mirar.length === 1 ? 'Hay una cosa que mirar:' : `Hay ${mirar.length} cosas que mirar:`, ...mirar.map((m) => `- ${m}`));
  if (ciego.length) partes.push('', 'No he podido mirar:', ...ciego.map((c) => `- ${c}`));
  if (lineasSalones.length) partes.push('', `Salones reales (${bd.salones}), últimas 24 h:`, ...lineasSalones.map((l) => `- ${l}`));
  partes.push('', 'El sistema:', `- ${lineaCopia}`, `- ${lineaFlujos}`);
  return partes.join('\n');
}

const motivo = (e) => String(e?.stderr || e?.message || e).trim().split('\n').pop().slice(0, 120);

function leerCopia() {
  const fichero = path.join(CARPETA_COPIAS, '.ultima.json');
  if (!existsSync(fichero)) return { fallo: 'no hay registro de ninguna copia' };
  try { return JSON.parse(readFileSync(fichero, 'utf8')); } catch (e) { return { fallo: motivo(e) }; }
}

function leerFlujos() {
  try {
    const salida = execFileSync('gh', ['run', 'list', '--branch', 'master', '--limit', '60', '--json', 'name,status,conclusion,createdAt'], {
      cwd: RAIZ, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000,
    });
    return estadoDeFlujos(JSON.parse(salida));
  } catch (e) { return { fallo: motivo(e) }; }
}

function leerBd() {
  // La CLI no puede correr a la vez que la copia: comparten el contenedor de pg_dump.
  try {
    const estado = execFileSync('systemctl', ['--user', 'is-active', 'mecha-copia.service'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (estado === 'active' || estado === 'activating') return { fallo: 'la copia diaria está en marcha' };
  } catch { /* is-active sale con error cuando no esta activa: es lo normal */ }
  try {
    const fila = consultar(SQL_INFORME)[0]?.informe;
    return fila ?? { fallo: 'la consulta no ha devuelto nada' };
  } catch (e) { return { fallo: motivo(e) }; }
}

if (process.argv[1]?.endsWith('informe-matinal.mjs')) {
  const texto = redactar({ bd: leerBd(), flujos: leerFlujos(), copia: leerCopia() });
  if (process.argv.includes('--simular')) {
    console.log(texto);
  } else {
    execFileSync('claude-telegram', [texto], { stdio: 'inherit', env: { ...process.env, CLAUDE_TELEGRAM_PREFIJO: '' } });
  }
}
