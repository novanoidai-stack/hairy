#!/usr/bin/env node
// La agenda con datos de prueba, sin tocar la base de datos: se interceptan las tablas de
// la agenda, se congela el reloj y el resto de la app corre de verdad sobre la demo. Sirve
// para ver los casos limite que la siembra de la demo no trae, y para probar arrastrar y
// deshacer sin escribir nada: las escrituras se quedan en memoria.
//
//   node scripts/agenda-simulada.mjs <carpeta> <puerto> [escena ...]
//
// Escenas: dia movil arrastre estirar deshacer semana mes cola densidades casos nunca
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const [carpeta = '/tmp/capturas-agenda', puerto = '8101', ...escenas] = process.argv.slice(2);
const BASE = `http://localhost:${puerto}`;
mkdirSync(carpeta, { recursive: true });

// Un viernes fijo: las capturas se comparan entre si y un domingo no tiene que romper nada.
const dia = new Date(2026, 10, 6);
const iso = (hhmm, d = dia) => {
  const [h, m] = hhmm.split(':').map(Number);
  const x = new Date(d);
  x.setHours(h, m, 0, 0);
  return x.toISOString();
};
const AHORA = new Date(iso('12:05'));

const profesionales = [
  { id: 'p1', nombre: 'María Soler', color: '#e0559a', activo: true, rol: 'Estilista', negocio_id: 'demo_salon_001' },
  { id: 'p2', nombre: 'Carlos Vega', color: '#3b82f6', activo: true, rol: 'Barbero', negocio_id: 'demo_salon_001' },
  { id: 'p3', nombre: 'Laura Peña', color: '#10b981', activo: true, rol: 'Colorista', negocio_id: 'demo_salon_001' },
  { id: 'p4', nombre: 'Nuria Gil', color: '#f59e0b', activo: true, rol: 'Estilista', negocio_id: 'demo_salon_001' },
  { id: 'p5', nombre: 'Sofía Ramos', color: '#8b5cf6', activo: true, rol: 'Estilista', negocio_id: 'demo_salon_001' },
];
const servicios = [
  { id: 's1', nombre: 'Tinte raíz', precio: 45, categoria_id: null, duracion_activa_min: 30, duracion_espera_min: 40 },
  { id: 's2', nombre: 'Corte y peinado', precio: 30, categoria_id: null, duracion_activa_min: 45, duracion_espera_min: 0 },
  { id: 's3', nombre: 'Corte caballero', precio: 18, categoria_id: null, duracion_activa_min: 30, duracion_espera_min: 0 },
  { id: 's4', nombre: 'Mechas balayage', precio: 95, categoria_id: null, duracion_activa_min: 60, duracion_espera_min: 45 },
  { id: 's5', nombre: 'Retoque flequillo', precio: 5, categoria_id: null, duracion_activa_min: 5, duracion_espera_min: 0 },
  { id: 's6', nombre: 'Recogido novia', precio: 80, categoria_id: null, duracion_activa_min: 60, duracion_espera_min: 0 },
];
const nombres = ['Elena Martínez', 'Sara Domínguez', 'Ana Ruiz', 'Marta Gil', 'Paula Vidal', 'Noa Sanz', 'Julia Campos', 'Pablo Navarro', 'Irene Mora', 'Lucía Prieto', 'Rosa Blanco', 'Teresa León', 'Inés Ortega', 'Carmen Vera', 'Alba Rey', 'Javier López'];
const clientes = nombres.map((nombre, i) => ({ id: `c${i}`, nombre, telefono: `600 000 0${String(i).padStart(2, '0')}`, alergias: i === 4 ? 'PPD' : null, fecha_nacimiento: null, etiquetas: [] }));

const fase = (id, orden, tipo, ini, fin, extra = {}) => ({ id, orden, tipo, inicio: iso(ini), fin: iso(fin), profesional_id: null, recurso_tipo: null, etiqueta: null, iniciada_at: null, cerrada_at: null, ...extra });
const cita = (id, prof, cli, srv, ini, fin, extra = {}) => ({
  id, profesional_id: prof, cliente_id: cli, servicio_id: srv, inicio: iso(ini), fin: iso(fin), fin_activa: iso(fin), fin_espera: iso(fin),
  estado: 'confirmada', notas: null, confirmada_cliente: false, oculta_en_calendario: false, grupo_id: null, orden_en_grupo: null, serie_id: null,
  cobrada: false, cobro_id: null, solape_forzado: false, deposito_requerido: false, deposito_pagado: false, created_at: iso('08:00'),
  cita_fases: [fase(`f-${id}`, 1, 'activa', ini, fin)], ...extra,
});
const tinte = (id, prof, cli, srv, a, b, c, d, extra = {}) => {
  const f1 = extra.iniciada ? { iniciada_at: iso(a) } : {};
  const { iniciada, relojReposo, ...resto } = extra;
  return cita(id, prof, cli, srv, a, d, {
    fin_activa: iso(b), fin_espera: iso(c),
    cita_fases: [
      fase(`f1-${id}`, 1, 'activa', a, b, { etiqueta: 'Aplicación', ...f1 }),
      fase(`f2-${id}`, 2, 'reposo', b, c, { etiqueta: 'Reposo', ...(relojReposo ? { iniciada_at: iso(b) } : {}) }),
      fase(`f3-${id}`, 3, 'activa', c, d, { etiqueta: 'Aclarado y peinado' }),
    ],
    ...resto,
  });
};

const citasBase = () => [
  // María: el dia tipico, con el reposo lleno.
  cita('a1', 'p1', 'c2', 's2', '09:00', '09:45', { estado: 'completada', cobrada: true }),
  cita('a2', 'p1', 'c3', 's2', '09:45', '10:30', { estado: 'completada' }),
  tinte('a3', 'p1', 'c0', 's1', '10:45', '11:15', '12:15', '12:45', { iniciada: true, relojReposo: true }),
  cita('a4', 'p1', 'c1', 's3', '11:20', '11:50', { estado: 'completada', cobrada: true }),
  cita('a5', 'p1', 'c9', 's5', '11:55', '12:10', { cita_fases: [fase('f-a5', 1, 'activa', '11:55', '12:10', { iniciada_at: iso('11:55') })] }),
  cita('a6', 'p1', 'c4', 's4', '13:00', '14:00', { estado: 'pendiente' }),
  cita('a7', 'p1', 'c5', 's3', '15:00', '15:15'),
  cita('a8', 'p1', 'c10', 's5', '15:15', '15:20'),
  cita('a9', 'p1', 'c11', 's2', '16:00', '17:00', { solape_forzado: true }),
  cita('a10', 'p1', 'c12', 's3', '16:30', '17:15', { solape_forzado: true }),
  // Carlos: cadena hacia Laura y una que va tarde.
  cita('b1', 'p2', 'c15', 's3', '09:30', '10:00', { estado: 'no_presentada' }),
  cita('b2', 'p2', 'c6', 's2', '10:15', '11:00', { grupo_id: 'g1', orden_en_grupo: 0, estado: 'completada' }),
  cita('b3', 'p2', 'c7', 's3', '11:55', '12:40'),
  tinte('b4', 'p2', 'c8', 's4', '13:00', '14:00', '14:45', '15:30', { deposito_requerido: true, deposito_pagado: false, estado: 'pendiente' }),
  cita('b5', 'p2', 'c13', 's2', '19:30', '20:30'),
  // Laura: el segundo eslabon, una que quiza no vino, descanso y reunion.
  tinte('c1', 'p3', 'c6', 's1', '11:00', '11:30', '12:10', '12:40', { grupo_id: 'g1', orden_en_grupo: 1, iniciada: true }),
  cita('c2', 'p3', 'c14', 's3', '11:30', '12:00', { estado: 'cancelada', oculta_en_calendario: false }),
  cita('c3', 'p3', 'c3', 's2', '13:00', '13:45', { estado: 'confirmada' }),
  // Nuria: media jornada, una que quiza no vino.
  cita('d1', 'p4', 'c1', 's2', '11:45', '12:30'),
  cita('d2', 'p4', 'c8', 's6', '12:45', '13:45', { grupo_id: 'g2', orden_en_grupo: 0, notas: 'Boda Alba (Boda)' }),
  cita('d3', 'p2', 'c14', 's6', '15:45', '16:45', { grupo_id: 'g2', orden_en_grupo: 1, notas: 'Boda Alba (Boda)' }),
];

const estado = {
  citas: citasBase(),
  bloqueos: [
    { id: 'k1', negocio_id: 'demo_salon_001', profesional_id: 'p3', tipo: 'descanso', motivo: 'Comida', inicio: iso('14:00'), fin: iso('15:00') },
    { id: 'k2', negocio_id: 'demo_salon_001', profesional_id: 'p3', tipo: 'reunion', motivo: 'Proveedor', inicio: iso('17:00'), fin: iso('18:00') },
    { id: 'k3', negocio_id: 'demo_salon_001', profesional_id: 'p5', tipo: 'vacaciones', motivo: null, inicio: iso('00:00'), fin: iso('23:59') },
  ],
  config: {},
  parches: [],
  cierres: [],
  extra: [],
};
const horarios = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dia_semana: d, abierto: d !== 6, apertura: '09:00:00', cierre: '20:00:00' }));
const horariosProf = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ profesional_id: 'p4', dia_semana: d, hora_inicio: '09:00:00', hora_fin: '14:00:00', turno: 1 }));
const espera = [
  { id: 'e1', negocio_id: 'demo_salon_001', cliente_id: 'c10', nombre: 'Rosa Blanco', telefono: null, servicio_id: 's1', profesional_id: null, franja: 'tarde', nota: null, estado: 'esperando', prioridad: 1, created_at: iso('08:00') },
  { id: 'e2', negocio_id: 'demo_salon_001', cliente_id: null, nombre: 'Mónica Díaz', telefono: '600 123 123', servicio_id: 's2', profesional_id: null, franja: 'cualquiera', nota: null, estado: 'esperando', prioridad: 0, created_at: iso('09:00') },
];
const cola = [
  { id: 'q1', negocio_id: 'demo_salon_001', cliente_nombre: 'Andrés', telefono: null, servicio_id: 's3', profesional_id: null, llegada_at: iso('11:50'), estado: 'esperando', orden: 1 },
  { id: 'q2', negocio_id: 'demo_salon_001', cliente_nombre: 'Rubén', telefono: null, servicio_id: null, profesional_id: 'p2', llegada_at: iso('11:30'), estado: 'en_atencion', orden: 0 },
];

function respuesta(route, cuerpo, status = 200) {
  const objeto = (route.request().headers()['accept'] || '').includes('vnd.pgrst.object');
  const data = objeto && Array.isArray(cuerpo) ? cuerpo[0] ?? null : cuerpo;
  return route.fulfill({ status, contentType: 'application/json', headers: { 'content-range': '0-999/*' }, body: JSON.stringify(data) });
}

async function montarRutas(contexto) {
  await contexto.route('**/rest/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const tabla = url.pathname.split('/rest/v1/')[1];
    const metodo = req.method();
    const q = url.searchParams;

    if (tabla === 'citas') {
      if (metodo === 'GET') {
        let lista = estado.citas;
        const prof = q.get('profesional_id');
        if (prof?.startsWith('eq.')) lista = lista.filter((c) => c.profesional_id === prof.slice(3));
        const ids = q.get('id');
        if (ids?.startsWith('in.(')) {
          const set = ids.slice(4, -1).split(',').map((x) => x.replace(/"/g, ''));
          lista = lista.filter((c) => set.includes(c.id));
        }
        const noId = q.get('id');
        if (noId?.startsWith('neq.')) lista = lista.filter((c) => c.id !== noId.slice(4));
        const est = q.get('estado');
        if (est?.startsWith('in.(')) {
          const set = est.slice(4, -1).split(',').map((x) => x.replace(/"/g, ''));
          lista = lista.filter((c) => set.includes(c.estado));
        }
        if (q.get('oculta_en_calendario') === 'eq.false') lista = lista.filter((c) => c.estado !== 'cancelada');
        return respuesta(route, lista);
      }
      if (metodo === 'PATCH') {
        const id = (q.get('id') || '').replace('eq.', '');
        const parche = JSON.parse(req.postData() || '{}');
        estado.parches.push({ id, parche });
        estado.citas = estado.citas.map((c) => (c.id === id ? { ...c, ...parche } : c));
        return route.fulfill({ status: 204, body: '' });
      }
    }
    if (tabla === 'cita_fases' && metodo === 'PATCH') return route.fulfill({ status: 204, body: '' });
    if (tabla === 'citas_historial') return route.fulfill({ status: 201, body: '' });
    if (metodo !== 'GET') return route.fulfill({ status: 204, body: '' });
    if (tabla === 'profesionales') return respuesta(route, [...profesionales, ...estado.extra]);
    if (tabla === 'servicios') return respuesta(route, servicios);
    if (tabla === 'clientes') return respuesta(route, clientes);
    if (tabla === 'bloqueos_profesional') return respuesta(route, estado.bloqueos);
    if (tabla === 'horarios_profesional') return respuesta(route, horariosProf);
    if (tabla === 'negocio_horarios') return respuesta(route, horarios);
    if (tabla === 'cierres_negocio') return respuesta(route, estado.cierres);
    if (tabla === 'categorias_servicio') return respuesta(route, []);
    if (tabla === 'citas_propuestas_cambio') return respuesta(route, []);
    if (tabla === 'lista_espera') return respuesta(route, espera);
    if (tabla === 'cola_dia') return respuesta(route, cola);
    if (tabla === 'negocio_config') {
      return respuesta(route, [{ config: estado.config }]);
    }
    return route.continue();
  });
}

async function abrir(navegador, { movil = false, ancho, alto, reloj = AHORA } = {}) {
  const contexto = await navegador.newContext({
    viewport: { width: ancho ?? (movil ? 390 : 1440), height: alto ?? (movil ? 844 : 900) },
    deviceScaleFactor: movil ? 2 : 1,
    isMobile: movil,
    hasTouch: movil,
    timezoneId: 'Europe/Madrid',
    locale: 'es-ES',
  });
  await montarRutas(contexto);
  const pagina = await contexto.newPage();
  await pagina.clock.setFixedTime(reloj);
  const errores = [];
  pagina.on('pageerror', (e) => errores.push(e.message.slice(0, 200)));
  await pagina.goto(`${BASE}/demo.html?share=1&intro=0`, { waitUntil: 'domcontentloaded' });
  await pagina.waitForTimeout(1500);
  await pagina.getByText('Prefiero explorar por libre').click({ timeout: 4000 }).catch(() => {});
  await pagina.getByRole('button', { name: 'Rechazar' }).first().click({ timeout: 2000 }).catch(() => {});
  const app = pagina.frameLocator('iframe[src*="/app"]');
  await app.locator('[data-mecha-cita]').first().waitFor({ state: 'attached', timeout: 45000 });
  await pagina.evaluate(() => {
    const f = document.getElementById('appFrame');
    for (let e = f; e && e !== document.body; e = e.parentElement) {
      for (const h of e.parentElement.children) if (h !== e) h.style.display = 'none';
      e.style.transform = 'none';
      e.style.position = 'static';
    }
    f.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:99999;border:0;background:#fff';
    // Sin esto la barra de scroll de la pagina de fuera sale como una franja negra.
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
  });
  await pagina.waitForTimeout(900);
  // Para probar estilos sin compilar: CSS_EXTRA=/ruta/prueba.css
  if (process.env.CSS_EXTRA) await marco(pagina).addStyleTag({ path: process.env.CSS_EXTRA });
  return { contexto, pagina, app, errores };
}

const marco = (pagina) => pagina.frames().find((f) => f.url().includes('/app')) ?? pagina.mainFrame();
const foto = (pagina, nombre) => pagina.screenshot({ path: path.join(carpeta, `${nombre}.png`) });
const scroll = (pagina, y) => marco(pagina).evaluate((v) => { const l = document.querySelector('.ag-lienzo'); if (l) l.scrollTop = v; }, y);
const rect = (pagina, id) => marco(pagina).evaluate((c) => { const r = document.querySelector(`[data-mecha-cita="${c}"]`)?.getBoundingClientRect(); return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null; }, id);

const navegador = await chromium.launch();
const todas = ['dia', 'movil', 'arrastre', 'estirar', 'semana', 'mes', 'cola', 'densidades', 'nunca', 'tableta', 'toque'];
const pedir = (e) => (escenas.length ? escenas : todas).includes(e);
const informe = [];

if (pedir('dia')) {
  const { pagina, contexto, errores } = await abrir(navegador);
  await foto(pagina, 'dia-1440-arriba');
  await scroll(pagina, 170);
  await pagina.waitForTimeout(200);
  await foto(pagina, 'dia-1440-mediodia');
  await scroll(pagina, 560);
  await pagina.waitForTimeout(200);
  await foto(pagina, 'dia-1440-tarde');
  if (errores.length) informe.push(`dia: ${errores.join(' | ')}`);
  await contexto.close();
}

if (escenas.includes('dbg')) {
  const { pagina, contexto } = await abrir(navegador);
  const r = await marco(pagina).evaluate(() => {
    const n = document.querySelector('[data-mecha-cita="a3"] .ag-nombre');
    const cs = getComputedStyle(n);
    const hojas = [];
    for (const h of document.styleSheets) {
      try { for (const regla of h.cssRules) { if (regla.selectorText && n.matches(regla.selectorText) && /color/.test(regla.cssText)) hojas.push(regla.cssText.slice(0, 160)); } } catch {}
    }
    return { color: cs.color, padre: getComputedStyle(n.parentElement).color, texto: n.textContent, hojas };
  });
  informe.push(JSON.stringify(r));
  await contexto.close();
}

if (pedir('movil')) {
  const { pagina, contexto, errores } = await abrir(navegador, { movil: true });
  await foto(pagina, 'dia-390');
  await scroll(pagina, 200);
  await pagina.waitForTimeout(200);
  await foto(pagina, 'dia-390-mediodia');
  if (errores.length) informe.push(`movil: ${errores.join(' | ')}`);
  await contexto.close();
}

if (pedir('arrastre')) {
  const { pagina, contexto, errores } = await abrir(navegador);
  await scroll(pagina, 400);
  await pagina.waitForTimeout(150);
  const r = await rect(pagina, 'c3');
  await pagina.mouse.move(r.x + 30, r.y + 10);
  await pagina.mouse.down();
  await pagina.mouse.move(r.x + 40, r.y + 40, { steps: 4 });
  await pagina.mouse.move(r.x + 40, r.y + 250, { steps: 10 });
  await pagina.waitForTimeout(250);
  await foto(pagina, 'arrastre-en-curso');
  await pagina.mouse.up();
  await pagina.waitForTimeout(600);
  await foto(pagina, 'arrastre-soltado');
  informe.push(`arrastre: parches ${JSON.stringify(estado.parches.slice(-1))}`);
  const antes = estado.citas.find((c) => c.id === 'c3').inicio;
  await marco(pagina).getByRole('button', { name: 'Deshacer' }).click({ timeout: 3000 }).catch((e) => informe.push(`sin boton deshacer: ${e.message.slice(0, 80)}`));
  await pagina.waitForTimeout(600);
  informe.push(`deshacer: ${antes} -> ${estado.citas.find((c) => c.id === 'c3').inicio} (original ${iso('13:00')})`);
  await foto(pagina, 'arrastre-deshecho');
  // Rechazo: encima de otra.
  const r2 = await rect(pagina, 'c3');
  const destino = await rect(pagina, 'a6');
  await pagina.mouse.move(r2.x + 30, r2.y + 10);
  await pagina.mouse.down();
  await pagina.mouse.move(destino.x + 30, destino.y + 12, { steps: 12 });
  await pagina.waitForTimeout(250);
  await foto(pagina, 'arrastre-encima');
  await pagina.mouse.up();
  await pagina.waitForTimeout(500);
  await foto(pagina, 'arrastre-dialogo');
  if (errores.length) informe.push(`arrastre: ${errores.join(' | ')}`);
  await contexto.close();
}

if (pedir('estirar')) {
  const { pagina, contexto, errores } = await abrir(navegador);
  await scroll(pagina, 400);
  await pagina.waitForTimeout(150);
  const r = await rect(pagina, 'c3');
  await pagina.mouse.move(r.x + r.w / 2, r.y + r.h - 3);
  await pagina.mouse.down();
  await pagina.mouse.move(r.x + r.w / 2, r.y + r.h + 30, { steps: 6 });
  await pagina.waitForTimeout(200);
  await foto(pagina, 'estirar-en-curso');
  await pagina.mouse.up();
  await pagina.waitForTimeout(500);
  await foto(pagina, 'estirar-soltado');
  informe.push(`estirar: ${JSON.stringify(estado.parches.slice(-1))}`);
  if (errores.length) informe.push(`estirar: ${errores.join(' | ')}`);
  await contexto.close();
}

if (pedir('semana') || pedir('mes')) {
  const { pagina, contexto, errores } = await abrir(navegador);
  await marco(pagina).getByRole('button', { name: 'Semana', exact: true }).click();
  await pagina.waitForTimeout(500);
  await foto(pagina, 'semana-1440');
  await marco(pagina).getByRole('button', { name: 'Mes', exact: true }).click();
  await pagina.waitForTimeout(500);
  await foto(pagina, 'mes-1440');
  if (errores.length) informe.push(`vistas: ${errores.join(' | ')}`);
  await contexto.close();
  const m = await abrir(navegador, { movil: true });
  await m.pagina.keyboard.press('Escape').catch(() => {});
  await marco(m.pagina).getByRole('button', { name: 'Más', exact: true }).click();
  await m.pagina.waitForTimeout(350);
  await foto(m.pagina, 'mas-390');
  await marco(m.pagina).getByRole('button', { name: 'Semana', exact: true }).click();
  await m.pagina.waitForTimeout(500);
  await foto(m.pagina, 'semana-390');
  await marco(m.pagina).getByRole('button', { name: 'Más', exact: true }).click();
  await m.pagina.waitForTimeout(250);
  await marco(m.pagina).getByRole('button', { name: 'Mes', exact: true }).click();
  await m.pagina.waitForTimeout(500);
  await foto(m.pagina, 'mes-390');
  await m.contexto.close();
}

if (pedir('cola')) {
  const { pagina, contexto, errores } = await abrir(navegador);
  await scroll(pagina, 170);
  await marco(pagina).getByRole('button', { name: /^Cola/ }).click();
  await pagina.waitForTimeout(600);
  await foto(pagina, 'cola-1440');
  if (errores.length) informe.push(`cola: ${errores.join(' | ')}`);
  await contexto.close();
  const m = await abrir(navegador, { movil: true });
  await marco(m.pagina).getByRole('button', { name: 'Más', exact: true }).click();
  await m.pagina.waitForTimeout(300);
  await marco(m.pagina).getByRole('button', { name: /^Cola del día/ }).click();
  await m.pagina.waitForTimeout(500);
  await foto(m.pagina, 'cola-390');
  await m.contexto.close();
}

if (pedir('densidades')) {
  const { pagina, contexto } = await abrir(navegador);
  await marco(pagina).getByRole('button', { name: 'Más', exact: true }).click();
  await pagina.waitForTimeout(250);
  await foto(pagina, 'menu-mas');
  await marco(pagina).getByRole('button', { name: 'Compacta', exact: true }).click();
  await pagina.keyboard.press('Escape');
  await pagina.waitForTimeout(300);
  await foto(pagina, 'densidad-compacta');
  await contexto.close();
}

if (pedir('nunca')) {
  estado.config = { solapamiento: 'nunca', compactEmpty: true, alertaReposo: true, alertaReposoUmbral: 0, slotInterval: 30, startOfWeek: 'dom' };
  const { pagina, contexto } = await abrir(navegador);
  await pagina.waitForTimeout(1500);
  await foto(pagina, 'ajustes-nunca-compacta');
  await marco(pagina).getByRole('button', { name: 'Semana', exact: true }).click();
  await pagina.waitForTimeout(400);
  await foto(pagina, 'ajustes-semana-domingo');
  await contexto.close();
  estado.config = {};
}

if (pedir('tableta')) {
  const { pagina, contexto, errores } = await abrir(navegador, { ancho: 820, alto: 1180 });
  await foto(pagina, 'dia-820');
  if (errores.length) informe.push(`tableta: ${errores.join(' | ')}`);
  await contexto.close();
}

if (pedir('toque')) {
  const { pagina, contexto, errores } = await abrir(navegador, { movil: true });
  await scroll(pagina, 340);
  await pagina.waitForTimeout(200);
  const r = await rect(pagina, 'a6');
  const cdp = await contexto.newCDPSession(pagina);
  const x = r.x + 60;
  const y = r.y + 30;
  const antes = estado.parches.length;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await pagina.waitForTimeout(450);
  for (let i = 1; i <= 8; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + i * 26 }] });
    await pagina.waitForTimeout(40);
  }
  await pagina.waitForTimeout(250);
  await foto(pagina, 'toque-arrastrando');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await pagina.waitForTimeout(600);
  await foto(pagina, 'toque-soltado');
  informe.push(`toque: ${estado.parches.length - antes} escrituras ${JSON.stringify(estado.parches.slice(antes))}`);
  if (errores.length) informe.push(`toque: ${errores.join(' | ')}`);
  await contexto.close();
}

if (escenas.includes('sincheckin')) {
  // Un salon que nunca pulsa «Ha llegado»: nadie va tarde y la hora dice quien esta en silla.
  const guardadas = estado.citas;
  estado.citas = citasBase().map((c) => ({ ...c, cita_fases: c.cita_fases.map((f) => ({ ...f, iniciada_at: null })) }));
  const v = await abrir(navegador);
  await scroll(v.pagina, 170);
  await v.pagina.waitForTimeout(250);
  await foto(v.pagina, 'sin-checkin-1440');
  const datos = await marco(v.pagina).evaluate(() => ({
    preguntas: document.querySelectorAll('.ag-pregunta').length,
    enCurso: [...document.querySelectorAll('[data-forma="en_salon"]')].map((n) => n.getAttribute('aria-label')),
  }));
  informe.push(`sin check-in: ${JSON.stringify(datos)}`);
  await v.contexto.close();
  const m = await abrir(navegador, { movil: true });
  await scroll(m.pagina, 200);
  await m.pagina.waitForTimeout(250);
  await foto(m.pagina, 'sin-checkin-390');
  await m.contexto.close();
  estado.citas = guardadas;
}

if (escenas.includes('casos')) {
  // 12 profesionales: scroll horizontal con la columna de horas fija.
  estado.extra = Array.from({ length: 7 }, (_, i) => ({ id: `x${i}`, nombre: ['Ana Vidal', 'Rocío Sanz', 'Eva Molina', 'Clara Nieto', 'Marta Ríos', 'Lola Pardo', 'Vera Soto'][i], color: '#888', activo: true, negocio_id: 'demo_salon_001' }));
  let v = await abrir(navegador);
  await marco(v.pagina).evaluate(() => { const l = document.querySelector('.ag-lienzo'); l.scrollLeft = 700; l.scrollTop = 170; });
  await v.pagina.waitForTimeout(250);
  await foto(v.pagina, 'caso-12-profesionales');
  informe.push(`12 profesionales: columnas ${await marco(v.pagina).locator('.ag-col').count()}`);
  await v.contexto.close();
  estado.extra = [];

  // Festivo con el dia entero cerrado.
  estado.cierres = [{ fecha: `${dia.getFullYear()}-${String(dia.getMonth() + 1).padStart(2, '0')}-${String(dia.getDate()).padStart(2, '0')}`, motivo: 'Fiesta local' }];
  const guardadas = estado.citas;
  // Una sola cita ese dia: tambien se comprueba que una cita en dia cerrado no desaparece.
  estado.citas = [cita('z1', 'p1', 'c0', 's2', '11:00', '12:00')];
  v = await abrir(navegador);
  await foto(v.pagina, 'caso-dia-cerrado');
  await v.contexto.close();
  estado.citas = guardadas;
  estado.cierres = [];

  // Horas comprimidas, nunca, alerta de reposo y paso de 30.
  estado.config = { compactEmpty: true, solapamiento: 'nunca', alertaReposo: true, alertaReposoUmbral: 1, slotInterval: 30, startOfWeek: 'dom' };
  estado.citas = [...guardadas, ...[['t1', '10:50', '11:00', '12:00', '12:10'], ['t2', '10:55', '11:05', '12:05', '12:15']].map(([id, a, b, c, d], i) => tinte(id, 'p1', `c${i + 5}`, 's1', a, b, c, d))];
  v = await abrir(navegador);
  await v.pagina.waitForTimeout(1200);
  const m = await marco(v.pagina).evaluate(() => ({
    alto: document.querySelector('.ag-cuerpo')?.style.height,
    huecos: document.querySelectorAll('.ag-hueco[data-ag-sin-arrastre]').length,
    alerta: document.querySelector('.ag-alerta-reposo')?.textContent,
  }));
  informe.push(`ajustes: ${JSON.stringify(m)}`);
  await marco(v.pagina).evaluate(() => { const l = document.querySelector('.ag-lienzo'); l.scrollTop = 99999; });
  await v.pagina.waitForTimeout(250);
  await foto(v.pagina, 'caso-compactada');
  await v.contexto.close();
  estado.config = {};
  estado.citas = guardadas;

  // Canceladas a la vista y teclado.
  v = await abrir(navegador);
  const mk = marco(v.pagina);
  await mk.getByRole('button', { name: /^Filtros/ }).click();
  await v.pagina.waitForTimeout(250);
  await foto(v.pagina, 'caso-filtros');
  await mk.getByRole('switch', { name: 'Ver canceladas' }).click();
  await v.pagina.waitForTimeout(800);
  await v.pagina.keyboard.press('Escape');
  await v.pagina.waitForTimeout(200);
  await foto(v.pagina, 'caso-canceladas');
  await mk.locator('.ag-barra').click({ position: { x: 760, y: 8 } });
  const pulsada = async () => mk.locator('.ag-vistas [aria-pressed="true"]').textContent();
  const res = [];
  for (const t of ['s', 'm', 'd']) {
    await v.pagina.keyboard.press(t);
    await v.pagina.waitForTimeout(250);
    res.push(`${t}=${await pulsada()}`);
  }
  const antesF = await mk.locator('.ag-fecha').textContent();
  await v.pagina.keyboard.press('ArrowRight');
  await v.pagina.waitForTimeout(250);
  const despuesF = await mk.locator('.ag-fecha').textContent();
  await v.pagina.keyboard.press('t');
  await v.pagina.waitForTimeout(250);
  const hoyF = await mk.locator('.ag-fecha').textContent();
  await v.pagina.keyboard.press('n');
  await v.pagina.waitForTimeout(500);
  const abierto = await mk.locator('text=Nueva cita').count();
  informe.push(`teclado: ${res.join(' ')} | ${antesF} -> ${despuesF} -> ${hoyF} | N abre: ${abierto}`);
  await v.contexto.close();
}

console.log(informe.join('\n'));
await navegador.close();
