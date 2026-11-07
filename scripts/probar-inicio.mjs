#!/usr/bin/env node
// Prueba Inicio de punta a punta en la app REAL, con su guarda, su puerto de escritura y
// su agenda, pero contra un backend de mentira: todo lo que iba a Supabase se contesta
// aqui mismo. Asi se puede dar de alta un salon sin tocar produccion.
//
//   node scripts/probar-inicio.mjs <carpeta de capturas> [puerto]

import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const carpeta = process.argv[2] ?? 'capturas-inicio';
const puerto = process.argv[3] ?? '8105';
const BASE = `http://localhost:${puerto}`;
const REF = 'vtrggiogjrhqtwbhbgia';
mkdirSync(carpeta, { recursive: true });

let fallos = 0;
const bien = (c, texto) => {
  console.log(`${c ? '  ok ' : 'FALLO'} ${texto}`);
  if (!c) fallos++;
};

// Lo que contesta la lectura de documentos. Cada prueba pone aqui lo que necesita.
const b_lectura = { actual: {}, propuestas: () => [] };

const JWT = `e30.${Buffer.from(JSON.stringify({ exp: 4102444800, sub: 'u1', role: 'authenticated' })).toString('base64url')}.firma`;

function backend({ perfil, tablas = {}, unicos = {} }) {
  const db = { ...tablas };
  const log = [];
  let id = 0;
  const filas = (t) => (db[t] ??= []);

  const filtrar = (lista, url) => {
    let out = lista;
    for (const [k, v] of url.searchParams) {
      if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k)) continue;
      if (v.startsWith('eq.')) out = out.filter((f) => String(f[k]) === v.slice(3));
      else if (v.startsWith('neq.')) out = out.filter((f) => String(f[k]) !== v.slice(4));
      else if (v.startsWith('in.(')) {
        const vals = v.slice(4, -1).split(',').map((x) => x.replace(/^"|"$/g, ''));
        out = out.filter((f) => vals.includes(String(f[k])));
      }
    }
    return out;
  };

  const manejar = async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const metodo = req.method();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
    const json = (body, status = 200, extra = {}) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json', ...extra }, body: JSON.stringify(body) });
    if (metodo === 'OPTIONS') return route.fulfill({ status: 200, headers: cors, body: '' });

    if (url.pathname.startsWith('/auth/v1/')) {
      if (url.pathname.endsWith('/user')) return json({ id: perfil.id, email: perfil.email, aud: 'authenticated', role: 'authenticated' });
      return json({ access_token: JWT, refresh_token: 'r', expires_in: 3600, expires_at: 4102444800, token_type: 'bearer', user: { id: perfil.id, email: perfil.email } });
    }
    if (url.pathname.startsWith('/functions/v1/')) {
      const nombre = url.pathname.split('/').pop();
      log.push({ op: 'fn', tabla: nombre, cuerpo: req.postDataJSON?.() });
      if (nombre === 'migracion-magica') return json({ ok: true, data: b_lectura.actual });
      return json({ ok: true, propuestas: b_lectura.propuestas(req.postDataJSON?.()) });
    }
    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      const nombre = url.pathname.split('/').pop();
      log.push({ op: 'rpc', tabla: nombre, cuerpo: req.postDataJSON?.() });
      if (nombre === 'is_staff') return json(false);
      if (nombre === 'acceso_salon_estado') return json({ modo: 'individual', tiene_pin: false, configurado: false });
      if (nombre === 'salones_externos_publico') {
        return json({ total: 1, salones: [{ nombre: 'Salón Prueba', direccion: 'Calle Real 3', ciudad: 'Toledo', telefono: null, web: null, lat: 39.8, lng: -4 }] });
      }
      return json(null);
    }

    const tabla = url.pathname.replace('/rest/v1/', '');
    const objeto = (req.headers().accept ?? '').includes('vnd.pgrst.object');
    if (tabla === 'profiles' && metodo === 'GET') return json(objeto ? perfil : [perfil]);
    if (metodo === 'GET' || metodo === 'HEAD') {
      const lista = filtrar(filas(tabla), url);
      const rango = { 'content-range': `0-${Math.max(0, lista.length - 1)}/${lista.length}` };
      if (metodo === 'HEAD') return route.fulfill({ status: 200, headers: { ...cors, ...rango }, body: '' });
      if (objeto) return lista.length ? json(lista[0], 200, rango) : json({ code: 'PGRST116', message: 'sin filas' }, 406);
      return json(lista, 200, rango);
    }
    const prefer = req.headers().prefer ?? '';
    const devolver = prefer.includes('return=representation');
    if (metodo === 'POST') {
      const entrada = [req.postDataJSON()].flat();
      log.push({ op: 'insert', tabla, cuerpo: entrada });
      const conflicto = url.searchParams.get('on_conflict')?.split(',');
      const salida = [];
      for (const f of entrada) {
        const previa = conflicto ? filas(tabla).find((o) => conflicto.every((c) => f[c] != null && o[c] === f[c])) : null;
        if (previa) {
          if (!prefer.includes('ignore-duplicates')) Object.assign(previa, f);
          salida.push(previa);
          continue;
        }
        const clash = (unicos[tabla] ?? []).some((cols) => filas(tabla).some((o) => cols.every((c) => o[c] === f[c])));
        if (clash) return json({ code: '23505', message: 'duplicate key' }, 409);
        const nueva = { id: `${tabla}-${++id}`, activo: true, ...f };
        filas(tabla).push(nueva);
        salida.push(nueva);
      }
      if (!devolver) return route.fulfill({ status: 201, headers: cors, body: '' });
      return json(objeto ? salida[0] : salida, 201);
    }
    if (metodo === 'PATCH') {
      const cambio = req.postDataJSON();
      log.push({ op: 'update', tabla, cuerpo: cambio });
      if (tabla === 'profiles') Object.assign(perfil, cambio);
      for (const f of filtrar(filas(tabla), url)) Object.assign(f, cambio);
      return route.fulfill({ status: 204, headers: cors, body: '' });
    }
    if (metodo === 'DELETE') {
      log.push({ op: 'delete', tabla });
      const fuera = new Set(filtrar(filas(tabla), url));
      db[tabla] = filas(tabla).filter((f) => !fuera.has(f));
      return route.fulfill({ status: 204, headers: cors, body: '' });
    }
    return json({});
  };
  return { manejar, db, log, filas };
}

const navegador = await chromium.launch();

async function abrir(b, { ancho = 1440, alto = 900, movil = false } = {}) {
  const contexto = await navegador.newContext({ viewport: { width: ancho, height: alto }, deviceScaleFactor: movil ? 2 : 1, isMobile: movil, hasTouch: movil });
  // Nada de esta prueba llega a Supabase, ni por HTTP ni por el canal en tiempo real.
  await contexto.route(`https://${REF}.supabase.co/**`, b.manejar);
  await contexto.routeWebSocket(/supabase\.co/, (ws) => ws.close());
  await contexto.route(/googletagmanager|vercel-insights|_vercel|fonts\.g/, (r) => r.abort());
  const sesion = { access_token: JWT, refresh_token: 'r', expires_in: 3600, expires_at: 4102444800, token_type: 'bearer', user: { id: b.perfil.id, email: b.perfil.email, aud: 'authenticated' } };
  await contexto.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [`sb-${REF}-auth-token`, JSON.stringify(sesion)]);
  const p = await contexto.newPage();
  p.errores = [];
  p.on('pageerror', (e) => p.errores.push(e.message.slice(0, 180)));
  return p;
}

const perfilNuevo = (extra = {}) => ({
  id: 'u1', email: 'ana@prueba.test', nombre: 'Ana', nombre_negocio: 'Salón Prueba', negocio_id: 'salon_prueba', role: 'owner', plan: 'esencial',
  phone: '600111222', codigo_postal: '45001', suscripcion_estado: 'prueba', trial_ends_at: '2099-01-01T00:00:00Z',
  privacy_accepted_at: null, privacy_policy_version: null, created_at: '2026-11-06', updated_at: '2026-11-06', ...extra,
});

const seguir = (p) => p.getByRole('button', { name: 'Seguir', exact: true }).click();

async function altaCompleta(sufijo, opciones) {
  console.log(`\nCuenta nueva ${sufijo}`);
  const perfil = perfilNuevo();
  const b = { ...backend({ perfil, unicos: { negocio_portal: [['slug']] } }), perfil };
  const inicio = Date.now();
  const p = await abrir(b, opciones);
  await p.goto(`${BASE}/app`, { waitUntil: 'domcontentloaded' });
  await p.waitForURL(/\/app\/inicio/, { timeout: 15000 });
  bien(true, 'de la cuenta nueva a Inicio, sin pasar por la agenda');
  await p.getByRole('heading', { name: /cómo se llama/i }).waitFor();
  bien(await p.getByLabel('Nombre del salón').inputValue() === 'Salón Prueba', 'el nombre del alta ya esta escrito');
  await p.getByRole('button', { name: /Salón Prueba Calle Real/ }).click();
  bien(await p.getByPlaceholder('Calle y número').inputValue() === 'Calle Real 3, Toledo', 'la sugerencia rellena la direccion');
  bien((await p.getByLabel('Teléfono').inputValue()).includes('600 111 222'), 'una sugerencia sin telefono no borra el del alta');
  await seguir(p);
  await p.getByRole('button', { name: 'Somos más' }).click();
  await p.getByLabel('Añadir a alguien').fill('Marta');
  await p.getByLabel('Añadir a alguien').press('Enter');
  await seguir(p);
  await p.getByRole('button', { name: 'Peluquería' }).click();
  await seguir(p);
  await p.getByRole('heading', { name: /cuándo abres/i }).waitFor();
  await seguir(p);
  await p.getByRole('button', { name: /Empiezo sin clientas/ }).click();
  await p.locator('.i-panel').waitFor({ timeout: 20000 });
  bien(/\/app\/?$/.test(new URL(p.url()).pathname), 'al terminar se llega a la agenda real');
  await p.waitForTimeout(1800);
  await p.screenshot({ path: path.join(carpeta, `real-agenda-${sufijo}.png`) });
  console.log(`  tiempo de maquina: ${((Date.now() - inicio) / 1000).toFixed(1)} s`);

  const f = b.filas;
  bien(f('servicios').length === 12 && f('servicios').every((s) => s.negocio_id === 'salon_prueba'), '12 servicios en su salon');
  const tinte = f('servicios').find((s) => s.nombre === 'Tinte de raíz');
  bien(tinte.duracion_espera_min === 35 && tinte.duracion_activa_extra_min === 15, 'el tinte lleva su reposo');
  bien(f('profesionales').length === 2, 'dos personas en la agenda');
  bien(f('profesionales')[0].profile_id === 'u1' && f('profesionales')[0].rol_acceso === 'owner', 'la ficha de la duena esta unida a su cuenta');
  const dias = [...new Set(f('horarios_profesional').map((h) => h.dia_semana))].sort();
  bien(JSON.stringify(dias) === '[1,2,3,4,5,6]', `el horario queda en el convenio de los profesionales: ${dias}`);
  bien(f('negocio_horarios').find((h) => h.dia_semana === 6)?.abierto === false, 'el domingo del salon es el 6');
  bien(f('negocio_portal')[0]?.slug === 'salon-prueba' && f('negocio_portal')[0]?.portal_activo === true, 'el enlace de reservas esta activo');
  const cfg = f('negocio_config')[0]?.config ?? {};
  bien(cfg.inicio?.estado === 'terminado' && cfg.bienvenidaVista === true, 'Inicio queda cerrado');
  bien(cfg.inicio?.borrador === undefined, 'no queda borrador en la configuracion');
  bien(b.perfil.privacy_accepted_at != null, 'el aviso de privacidad queda aceptado sin modal aparte');
  bien(await p.getByRole('button', { name: 'Apunta tu primera cita' }).isVisible(), 'la lista propone la primera cita');
  await p.getByRole('button', { name: 'Apunta tu primera cita' }).click();
  await p.waitForTimeout(1200);
  await p.screenshot({ path: path.join(carpeta, `real-primera-cita-${sufijo}.png`) });
  // El buscador de clienta solo existe dentro de la nueva cita: un boton «Nueva cita» no vale.
  // Vale para los dos compositores: el antiguo y el del frente Cita.
  bien(await p.getByPlaceholder(/Buscar cliente|Quién viene/i).first().isVisible(), 'esa fila abre la nueva cita de la agenda');
  const sinClienta = p.getByRole('option', { name: /Sin clienta/ });
  if (await sinClienta.count()) await sinClienta.click();
  await p.waitForTimeout(500);
  bien(await p.getByText('Corte de mujer').first().isVisible(), 'y ofrece los servicios recien guardados');

  await p.reload({ waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(2500);
  bien(!/inicio/.test(p.url()), 'al recargar no vuelve a salir Inicio');
  bien(p.errores.length === 0, `sin errores de pagina ${p.errores.slice(0, 2).join(' | ')}`);
  await p.context().close();
}

async function noLoVe(titulo, perfil, tablas) {
  console.log(`\n${titulo}`);
  const b = { ...backend({ perfil, tablas }), perfil };
  const p = await abrir(b);
  await p.goto(`${BASE}/app`, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(3500);
  bien(!/inicio/.test(p.url()), 'se queda en la agenda');
  bien(await p.locator('.i-raiz').count() === 0, 'no ve la puesta en marcha');
  // La cubierta tiene un tope de 3 s desde que la app arranca, y con la maquina cargada eso
  // puede ser despues de un reloj fijo. Lo que no puede pasar es que se quede puesta.
  const tapada = await p.locator('.i-cubierta').waitFor({ state: 'detached', timeout: 8000 }).then(() => false, () => true);
  bien(!tapada, 'no se queda tapada la pantalla');
  bien(await p.locator('.i-panel, .i-pastilla').count() === 0, 'tampoco la lista de lo que falta');
  await p.screenshot({ path: path.join(carpeta, `real-${titulo.split(' ')[0].toLowerCase()}.png`) });
  await p.context().close();
  return b;
}

async function abandono() {
  console.log('\nAbandonar a mitad y volver');
  const perfil = perfilNuevo();
  const b = { ...backend({ perfil }), perfil };
  const p = await abrir(b);
  await p.goto(`${BASE}/app`, { waitUntil: 'domcontentloaded' });
  await p.getByRole('heading', { name: /cómo se llama/i }).waitFor({ timeout: 15000 });
  await seguir(p);
  await p.getByRole('button', { name: 'Solo yo' }).click();
  await p.getByRole('button', { name: 'Barbería' }).click();
  await p.getByLabel('Precio de Corte', { exact: true }).fill('17');
  bien(!b.filas('servicios').length, 'contestar no escribe nada todavia');

  await p.reload({ waitUntil: 'domcontentloaded' });
  await p.getByRole('heading', { name: /qué haces/i }).waitFor({ timeout: 15000 });
  bien(true, 'al recargar sigue en la misma pregunta');
  bien(await p.getByLabel('Precio de Corte', { exact: true }).inputValue() === '17', 'y con lo que habia escrito');
  bien(await p.getByText(/Hola de nuevo, Ana/).count() === 1, 'saluda como a quien vuelve');

  // El atras del navegador va a la pregunta anterior: es el gesto de volver en Android.
  await seguir(p);
  await p.getByRole('heading', { name: /cuándo abres/i }).waitFor();
  await p.goBack();
  await p.getByRole('heading', { name: /qué haces/i }).waitFor({ timeout: 5000 });
  bien(/inicio/.test(p.url()), 'el atras del navegador vuelve a la pregunta anterior');
  await p.getByLabel('Precio de Corte', { exact: true }).waitFor();

  await p.getByRole('button', { name: 'Seguir luego' }).click();
  await p.waitForURL((u) => !u.pathname.includes('inicio'), { timeout: 12000 });
  await p.waitForTimeout(1500);
  bien(b.filas('servicios').length === 7, 'al salir se guarda lo contestado');
  bien(b.filas('negocio_config')[0]?.config?.inicio?.estado === 'en_curso', 'y queda en curso');
  const pastilla = await p.locator('.i-pastilla').count();
  bien(pastilla === 1, 'en la agenda queda la pastilla para seguir');
  bien(await p.getByText(/necesita tu aceptación/).count() === 0, 'la agenda no queda tapada por el aviso de privacidad');
  bien(b.perfil.privacy_accepted_at != null, 'lo aceptado en la primera pregunta cuenta tambien al salir');
  await p.screenshot({ path: path.join(carpeta, 'real-seguir-luego.png') });

  // Otra sesion del navegador: vuelve a Inicio, sin duplicar lo guardado.
  await p.evaluate(() => sessionStorage.clear());
  await p.goto(`${BASE}/app`, { waitUntil: 'domcontentloaded' });
  await p.waitForURL(/\/app\/inicio/, { timeout: 15000 });
  await p.getByRole('heading', { name: /qué haces/i }).waitFor({ timeout: 10000 });
  bien(true, 'en la siguiente sesion vuelve donde lo dejo');
  await seguir(p);
  await seguir(p);
  await p.getByRole('button', { name: /Empiezo sin clientas/ }).click();
  await p.locator('.i-panel').waitFor({ timeout: 20000 });
  bien(b.filas('servicios').length === 7, 'terminar no duplica los servicios');
  bien(b.filas('profesionales').length === 1, 'ni las personas');
  bien(p.errores.length === 0, `sin errores de pagina ${p.errores.slice(0, 2).join(' | ')}`);
  await p.context().close();
}

async function sinRed() {
  console.log('\nSin conexion al terminar');
  const perfil = perfilNuevo();
  const b = { ...backend({ perfil }), perfil };
  const p = await abrir(b, { ancho: 390, alto: 844, movil: true });
  await p.goto(`${BASE}/app`, { waitUntil: 'domcontentloaded' });
  await p.getByRole('heading', { name: /cómo se llama/i }).waitFor({ timeout: 15000 });
  await seguir(p);
  await p.getByRole('button', { name: 'Solo yo' }).click();
  await p.context().setOffline(true);
  await p.getByRole('button', { name: 'Uñas' }).click();
  await seguir(p);
  await seguir(p);
  await p.getByRole('button', { name: /Empiezo sin clientas/ }).click();
  await p.getByText(/Sin conexión/).first().waitFor({ timeout: 10000 });
  await p.screenshot({ path: path.join(carpeta, 'real-sin-red-390.png') });
  bien(true, 'se puede contestar sin red y al final lo dice');
  await p.context().setOffline(false);
  await p.locator('.i-panel').waitFor({ timeout: 20000 });
  bien(b.filas('servicios').length === 7, 'al volver la red termina solo');
  await p.context().close();
}

async function fotoDeLaCarta() {
  console.log('\nFoto de la carta, por el camino real');
  const perfil = perfilNuevo();
  const b = { ...backend({ perfil }), perfil };
  const p = await abrir(b);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  const archivo = { name: 'carta.png', mimeType: 'image/png', buffer: png };
  await p.goto(`${BASE}/app`, { waitUntil: 'domcontentloaded' });
  await p.getByRole('heading', { name: /cómo se llama/i }).waitFor({ timeout: 15000 });
  await seguir(p);
  await p.getByRole('button', { name: 'Solo yo' }).click();

  b_lectura.actual = { resumen: 'Ilegible', servicios: [], clientes: [], profesionales: [], citas: [] };
  await p.setInputFiles('input[type=file]', archivo);
  await p.getByRole('alert').waitFor({ timeout: 8000 });
  bien((await p.getByRole('alert').textContent()).includes('de frente y con luz'), 'una foto ilegible dice que hacer, sin lista vacia');

  b_lectura.actual = {
    resumen: 'Carta', avisos: ['Un precio no se leía bien.'], clientes: [], citas: [], profesionales: [{ nombre: 'Marta' }],
    servicios: [{ nombre: 'Tinte raíz', precio: 36, duracion_min: 90, categoria: 'Color' }, { nombre: 'Corte', precio: 20, duracion_min: 30, categoria: 'Corte' }, { nombre: 'Baño de color', precio: 25, duracion_min: 45, categoria: 'Color' }],
  };
  b_lectura.propuestas = (cuerpo) => (cuerpo?.servicios ?? []).filter((s) => /baño/i.test(s.nombre)).map((s) => ({
    id: s.id, duracion_activa_min: 20, duracion_espera_min: 15, confianza: 'alta',
  }));
  await p.setInputFiles('input[type=file]', archivo);
  await p.getByText(/He sacado 3 servicios/).waitFor({ timeout: 8000 });
  bien(await p.getByText('Un precio no se leía bien.').count() === 1, 'los avisos de la lectura se ensenan');
  await p.waitForTimeout(600);
  const llamada = b.log.find((l) => l.tabla === 'tecnificar-catalogo');
  bien(llamada?.cuerpo?.servicios?.length === 3, 'la IA recibe la carta leida antes de guardar nada');
  bien(b.filas('servicios').length === 0, 'revisar no escribe');
  bien(await p.getByLabel('Minutos de reposo').count() === 2, 'tinte por la tabla local y bano por la propuesta de la IA');
  await seguir(p);
  await seguir(p);
  await p.getByRole('button', { name: /Empiezo sin clientas/ }).click();
  await p.locator('.i-panel').waitFor({ timeout: 20000 });
  const bano = b.filas('servicios').find((s) => s.nombre === 'Baño de color');
  bien(bano?.duracion_espera_min === 15 && bano?.duracion_activa_min === 20 && bano?.duracion_activa_extra_min === 10, 'el reposo propuesto se guarda en sus tres tramos');
  b_lectura.propuestas = () => [];

  // Desde la lista: traer a las clientas despues, con el mismo paso y sin rehacer nada.
  b_lectura.actual = {
    resumen: 'Agenda', servicios: [], profesionales: [], citas: [],
    clientes: [{ nombre: 'Eva Ruiz', telefono: '+34611222333' }, { nombre: 'Sara Gil', telefono: '' }],
  };
  await p.getByRole('button', { name: 'Trae a tus clientas' }).click();
  await p.waitForURL(/inicio\?.*solo=1/, { timeout: 8000 });
  await p.getByRole('heading', { name: /traes a tus clientas/i }).waitFor({ timeout: 10000 });
  await p.locator('input[type=file]').first().setInputFiles(archivo);
  await p.getByText(/He encontrado 2 clientas/).waitFor({ timeout: 8000 });
  await p.getByRole('button', { name: 'Guardar' }).click();
  await p.waitForURL((u) => !u.pathname.includes('inicio'), { timeout: 15000 });
  bien(b.filas('clientes').length === 2, 'el paso suelto guarda las clientas');
  bien(b.filas('servicios').length === 3 && b.filas('profesionales').length === 1, 'y no toca ni duplica lo demas');
  await p.waitForTimeout(1500);
  await p.locator('.i-pastilla').click().catch(() => {});
  await p.waitForTimeout(400);
  bien(await p.getByRole('button', { name: 'Trae a tus clientas' }).count() === 0, 'y esa fila desaparece sola de la lista');
  bien(p.errores.length === 0, `sin errores de pagina ${p.errores.slice(0, 2).join(' | ')}`);
  await p.context().close();
}

await altaCompleta('1440', { ancho: 1440, alto: 900 });
await altaCompleta('390', { ancho: 390, alto: 844, movil: true });
await noLoVe('Empleado invitado', perfilNuevo({ role: 'employee', nombre: 'Marta' }), {});
await noLoVe('Configurado (salon ya montado)', perfilNuevo({ privacy_accepted_at: '2026-01-01', privacy_policy_version: 'x' }), {
  servicios: [{ id: 's1', negocio_id: 'salon_prueba', nombre: 'Corte', precio: 15, duracion_activa_min: 30, activo: true }],
  profesionales: [{ id: 'p1', negocio_id: 'salon_prueba', nombre: 'Ana', activo: true }],
  horarios_profesional: [{ id: 'h1', profesional_id: 'p1', dia_semana: 1, turno: 1, hora_inicio: '09:00', hora_fin: '20:00' }],
  negocio_horarios: [{ id: 'n1', negocio_id: 'salon_prueba', dia_semana: 0, abierto: true, apertura: '09:00', cierre: '20:00' }],
  negocio_config: [{ negocio_id: 'salon_prueba', config: { nombre: 'Salón Prueba', direccion: 'Calle Real 3', telefono: '600111222' } }],
});
await abandono();
await sinRed();
await fotoDeLaCarta();

await navegador.close();
console.log(fallos ? `\n${fallos} comprobaciones fallidas` : '\nTodo correcto');
process.exit(fallos ? 1 : 0);
