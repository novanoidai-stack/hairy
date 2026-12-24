// La web propia de un negocio (<slug>.mechaa.es) vive en cuatro sitios que tienen que decir lo mismo:
// las direcciones (lib/negocio/enlaces.ts), las rutas y la CSP (vercel.json), el HTML que deja hecho el
// build (scripts/portal/documento.mjs) y la base de datos. Si uno se mueve solo, nadie ve un error: un
// enlace impreso en un cartel lleva a una pagina que no existe.
//
// Ejecutar: node --test scripts/vigilantes/web-propia.test.mjs
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { RAIZ, leer } from './nucleo.mjs';
import { cabeceras, patron, resolver } from '../portal/rutas.mjs';
import { fichaLocal, manifiesto, paginaDeNegocio, paginaDeTodos, rutaCorta } from '../portal/documento.mjs';

const vercel = JSON.parse(leer('vercel.json'));
const PROPIO = 'el-local.mechaa.es';
const TODOS = 'www.mechaa.es';
// El HTML que deja el build: el de todos siempre, y el de `el-local`.
const PAGINAS = ['reserva', 'cita', 'pago', 'pagar', 'presupuesto', 'contacto', 'resena', 'inicio', 'club', 'tienda', 'domicilio', 'recorrido'];
const hechos = new Set(['/', '/index.html', '/acceso.html', '/privacidad.html', '/app/index.html', '/salones.html', '/salon.html',
  ...PAGINAS.map((p) => `/portal/${p}.html`), ...PAGINAS.map((p) => `/portal/n/el-local/${p}.html`)]);
const ir = (host, ruta) => resolver(vercel, { host, ruta }, (f) => hechos.has(f));

test('en su direccion, cada pagina corta es la suya', () => {
  assert.deepEqual(ir(PROPIO, '/'), { redirige: '/inicio', fijo: false });
  const rutas = { '/inicio': 'inicio', '/reservar': 'reserva', '/club': 'club', '/cartas': 'tienda', '/tienda': 'tienda', '/productos': 'tienda', '/domicilio': 'domicilio', '/recorrido': 'recorrido', '/app/cita/abc': 'cita', '/app/pago/ok': 'pago', '/app/resena/el-local': 'resena' };
  for (const [ruta, pagina] of Object.entries(rutas)) assert.deepEqual(ir(PROPIO, ruta), { fichero: `/portal/n/el-local/${pagina}.html` }, ruta);
});

test('si el build no llego a hacer su HTML, vale el de todos', () => {
  assert.deepEqual(ir('otro.mechaa.es', '/club'), { fichero: '/portal/club.html' });
  assert.deepEqual(ir('otro.mechaa.es', '/app/cita/abc'), { fichero: '/portal/cita.html' });
});

test('el programa se abre siempre en www: las funciones solo aceptan ese origen', () => {
  assert.equal(ir(PROPIO, '/programa').redirige, 'https://www.mechaa.es/acceso.html?negocio=el-local');
  assert.equal(ir(PROPIO, '/acceso.html').redirige, 'https://www.mechaa.es/acceso.html?negocio=el-local');
  // Los correos de la contrasena llevan a la direccion del negocio; el codigo va tras la almohadilla.
  assert.equal(ir(PROPIO, '/restablecer.html').redirige, 'https://www.mechaa.es/restablecer.html?negocio=el-local');
  assert.equal(ir(PROPIO, '/app').redirige, 'https://www.mechaa.es/app');
  assert.equal(ir(PROPIO, '/app/agenda').redirige, 'https://www.mechaa.es/app/agenda');
  assert.equal(ir(PROPIO, '/app/clientes/123').redirige, 'https://www.mechaa.es/app/clientes/123');
});

test('en www no cambia nada, y sin web propia estan las mismas paginas', () => {
  assert.deepEqual(ir(TODOS, '/'), { fichero: '/' });
  assert.deepEqual(ir(TODOS, '/app/agenda'), { fichero: '/app/index.html' });
  assert.deepEqual(ir(TODOS, '/app/r/el-local'), { fichero: '/portal/reserva.html' });
  for (const p of ['inicio', 'club', 'tienda', 'domicilio']) assert.deepEqual(ir(TODOS, `/app/${p}/el-local`), { fichero: `/portal/${p}.html` });
  for (const r of ['/club', '/cartas', '/inicio', '/reservar', '/programa']) assert.equal(ir(TODOS, r), null, r);
  assert.equal(ir('hairy-two.vercel.app', '/salones').redirige, 'https://www.mechaa.es/salones');
});

test('todas llevan la CSP estricta, y solo una', () => {
  for (const ruta of ['/inicio', '/reservar', '/club', '/cartas', '/tienda', '/productos', '/domicilio', '/recorrido', '/app/club/x', '/app/tienda/x', '/app/inicio/x', '/app/domicilio/x', '/app/r/x']) {
    const csp = cabeceras(vercel, { host: PROPIO, ruta }, 'Content-Security-Policy');
    assert.equal(csp.length, 1, `${ruta} recibe ${csp.length} CSP`);
    assert.ok(!csp[0].includes('unsafe-inline'), ruta);
  }
});

// `/app/club` es una pantalla del programa y `/app/club/<slug>`, la web de un negocio. Con la CSP de la web, el programa
// se queda sin estilos al recargar: por el menu no se nota, porque no se vuelve a pedir la pagina.
test('las pantallas del programa llevan la del programa, y solo una', () => {
  const pantallas = [...readdirSync(path.join(RAIZ, 'app/(tabs)')), ...readdirSync(path.join(RAIZ, 'app'))].map((f) => /^([a-z][a-z-]*)\.web\.tsx$/.exec(f)?.[1]).filter(Boolean);
  assert.ok(pantallas.includes('club') && pantallas.includes('inicio') && pantallas.length >= 17, `solo encuentro ${pantallas.length} pantallas`);
  for (const ruta of ['/app', ...pantallas.map((p) => `/app/${p}`)]) {
    const csp = cabeceras(vercel, { host: TODOS, ruta }, 'Content-Security-Policy');
    assert.equal(csp.length, 1, `${ruta} recibe ${csp.length} CSP`);
    assert.match(csp[0], /style-src 'self' 'unsafe-inline'/, ruta);
  }
});

test('los enlaces que compone el programa existen en vercel.json', () => {
  const fuente = leer('lib/negocio/enlaces.ts');
  const largas = [...(/EN_LA_APP[^{]*\{([^}]+)\}/.exec(fuente)?.[1] ?? '').matchAll(/(\w+): '(\w+)'/g)];
  assert.equal(largas.length, 5, 'no encuentro EN_LA_APP en lib/negocio/enlaces.ts');
  for (const [, , larga] of largas) assert.ok(ir(TODOS, `/app/${larga}/x`)?.fichero.startsWith('/portal/'), larga);
  const nombres = [...(/RUTAS_TIENDA = \[([^\]]+)\]/.exec(fuente)?.[1] ?? '').matchAll(/'(\w+)'/g)].map((m) => m[1]);
  assert.deepEqual(nombres.map((n) => rutaCorta({ paginas: { tienda: n } }, 'tienda')), nombres.map((n) => `/${n}`));
  for (const n of [...nombres, ...largas.map(([, corta]) => corta)]) assert.ok(ir(PROPIO, `/${n}`)?.fichero?.startsWith('/portal/n/'), n);
});

test('la cita, el presupuesto o la opinion de alguien se abren en las dos direcciones', () => {
  const sueltas = [...(/type PaginaSuelta = ([^;]+);/.exec(leer('lib/negocio/enlaces.ts'))?.[1] ?? '').matchAll(/'(\w+)'/g)].map((m) => m[1]);
  assert.ok(sueltas.length >= 6, 'no encuentro PaginaSuelta en lib/negocio/enlaces.ts');
  for (const p of sueltas) {
    assert.equal(ir(PROPIO, `/app/${p}/x`)?.fichero, `/portal/n/el-local/${p}.html`, p);
    assert.equal(ir(TODOS, `/app/${p}/x`)?.fichero, `/portal/${p}.html`, p);
  }
});

// Compuesta a mano sale siempre la de www, y el cartel de un negocio con web propia lleva la de otro.
const A_MANO = /\/(?:r|inicio|club|tienda|domicilio|cita|pago|pagar|presupuesto|contacto|resena)\/\$\{/;
const CON_MOTIVO = {
  'lib/pos/qrPagoRapido.ts': 'no lo usa ninguna pantalla',
};

test('el programa no compone a mano las direcciones publicas del negocio', () => {
  const ficheros = ['app', 'components', 'lib'].flatMap((d) => readdirSync(path.join(RAIZ, d), { recursive: true })
    .map((f) => path.posix.join(d, String(f).split(path.sep).join('/'))))
    // Las paginas publicas no salen de donde estan: sus enlaces son del propio sitio.
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !/^(components|lib)\/portal\//.test(f) && f !== 'lib/negocio/enlaces.ts');
  assert.ok(ficheros.length > 300, `solo encuentro ${ficheros.length} ficheros`);
  const aMano = ficheros.filter((f) => leer(f).split('\n').some((l) => A_MANO.test(l) && !/^\s*(\/\/|\*)/.test(l)));
  assert.deepEqual(aMano.sort(), Object.keys(CON_MOTIVO).sort(), 'usa urlNegocio() o urlSuelta() de lib/negocio/enlaces.ts');
});

const web = {
  slug: 'el-local', buscadores: true, nombre: 'El Local "Uno"', logo: 'https://x/logo.svg', color: '#111111', direccion: 'Calle Mayor, 1', telefono: '600 000 000', idioma: 'es', tema: 'oscuro',
  dominio: PROPIO, icono: 'https://x/icono.png', compartir: 'https://x/og.png', descripcion: 'Una barberia </script><b>', ciudad: 'Madrid', provincia: 'Madrid', codigo_postal: '28041',
  lat: 40.36, lng: -3.69, redes: { instagram: 'https://instagram.com/ellocal' }, valoracion: null, resenas_total: 0,
  paginas: { inicio: true, reservar: true, club: false, tienda: 'Cartas', domicilio: true },
  servicios: [{ nombre: 'Corte', precio: 15, descripcion: null }, { nombre: 'Tinte', precio: 0 }],
  horario: [{ dia: 0, abierto: true, apertura: '10:00:00', cierre: '21:00:00', pausa_inicio: '14:00:00', pausa_fin: '16:00:00' }, { dia: 6, abierto: false }],
};
const plantilla = leer('components/portal/plantilla.html');
const piezas = { SUPABASE: 'https://x', CSS: '', PRECARGAS: '', JS: '/a.js' };

test('el HTML hecho dice de quien es y no se rompe con lo que escriba el negocio', () => {
  const html = paginaDeNegocio(plantilla, piezas, 'inicio', web, '<p>hola</p>');
  assert.match(html, /<html lang="es" data-negocio="el-local" data-tema="oscuro">/);
  assert.match(html, /<title>El Local &quot;Uno&quot; en Madrid<\/title>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/el-local\.mechaa\.es\/">/);
  assert.match(html, /content="index, follow/);
  assert.equal(html.match(/<\/script>/g).length, html.match(/<script/g).length, 'algo ha cerrado un script antes de tiempo');
  assert.equal(JSON.parse(/id="datos">(.+?)<\/script>/.exec(html)[1]).descripcion, web.descripcion);
  assert.ok(!/\{\{/.test(html));
  assert.ok(!/mecha\b/i.test(html.replace(/mechaa\.es/g, '')), 'nombra a Mecha');
});

test('sin nombre publico, que es opcional, nada de la cabecera dice «null»', () => {
  for (const pagina of ['inicio', 'reserva', 'club', 'tienda', 'domicilio', 'cita']) {
    const html = paginaDeNegocio(plantilla, piezas, pagina, { ...web, nombre: null }, '');
    assert.match(html, /<title>[^<]{4,}<\/title>/, pagina);
    assert.ok(!/null|undefined/.test(html.slice(0, html.indexOf('</head>'))), pagina);
  }
});

test('una seccion cerrada o la cita de alguien no salen en los buscadores', () => {
  assert.match(paginaDeNegocio(plantilla, piezas, 'club', web), /noindex/);
  assert.match(paginaDeNegocio(plantilla, piezas, 'cita', web), /noindex/);
  assert.match(paginaDeNegocio(plantilla, piezas, 'recorrido', web), /noindex/);
  assert.match(paginaDeNegocio(plantilla, piezas, 'tienda', web), /href="https:\/\/el-local\.mechaa\.es\/cartas"/);
  assert.match(paginaDeTodos(plantilla, piezas, 'club'), /noindex/);
  assert.match(paginaDeNegocio(plantilla, piezas, 'inicio', { ...web, buscadores: false }), /noindex/);
});

test('la ficha del local solo dice lo que hay: ni valoraciones sin opiniones ni precios a cero', () => {
  const f = fichaLocal(web);
  assert.equal(f.aggregateRating, undefined);
  assert.deepEqual(f.makesOffer.map((o) => o.itemOffered.name), ['Corte']);
  assert.deepEqual(f.openingHoursSpecification.map((t) => [t.dayOfWeek, t.opens, t.closes]), [['Monday', '10:00', '14:00'], ['Monday', '16:00', '21:00']]);
});

test('en la pantalla del movil va con su nombre y su icono', () => {
  const m = manifiesto(web);
  assert.equal(m.short_name, 'El Local');
  assert.equal(m.start_url, '/inicio');
  assert.equal(m.background_color, '#0B0B0C');
});

test('el interprete de rutas entiende lo que usa vercel.json', () => {
  for (const r of [...vercel.rewrites, ...vercel.redirects, ...vercel.headers]) assert.ok(patron(r.source) instanceof RegExp, r.source);
  assert.deepEqual({ ...patron('/app/:path*').exec('/app/a/b').groups }, { path: 'a/b' });
  assert.ok(patron('/app/:path*').test('/app'));
  assert.ok(!patron('/app/r/:slug').test('/app/r/a/b'));
});

test('la direccion de la base de datos con la que se prueba es la de produccion', () => {
  // serve-web la cambia por la copia: si algun dia cambia el proyecto, el espejo hablaria con el viejo.
  const url = /DEFAULT_SUPABASE_URL = '([^']+)'/.exec(leer('scripts/seo/data.mjs'))?.[1];
  assert.ok(url);
  for (const f of ['scripts/serve-web.mjs', 'scripts/api-copia.mjs']) assert.ok(leer(f).includes(`'${url}'`), path.join(RAIZ, f));
});
