import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { RAIZ } from './nucleo.mjs';

// EL MODO OSCURO CUELGA DE UN ATRIBUTO EN LA RAIZ (Fase B, 7 nov 2026).
//
// Todos los colores de la app son variables de app/globals.css. Eso funciona mientras nadie vuelva a
// escribir un color a mano, y se rompe sin ruido: un blanco suelto no falla en ningun test, solo se
// ve en oscuro y solo si alguien abre esa hoja. Por eso lo que hay que vigilar son los hilos: que el
// script del <head> y lib/tema.ts digan lo mismo, que no se use una variable que no existe, y que los
// colores a mano no vuelvan a crecer.

const leer = (f) => readFileSync(path.join(RAIZ, f), 'utf8');

function ficheros(dir) {
  const salida = [];
  for (const nombre of readdirSync(path.join(RAIZ, dir))) {
    const ruta = path.posix.join(dir, nombre);
    if (statSync(path.join(RAIZ, ruta)).isDirectory()) salida.push(...ficheros(ruta));
    else salida.push(ruta);
  }
  return salida;
}

// Portal y landing tienen su propia hoja y se quedan en claro: fuera del encargo a proposito.
const DE_LA_APP = [...ficheros('app'), ...ficheros('components'), ...ficheros('lib')]
  .filter((f) => /\.(css|tsx?)$/.test(f) && !/\.test\./.test(f))
  .filter((f) => !f.startsWith('components/portal/') && !f.startsWith('lib/portal/'));

const css = leer('app/globals.css');
const bloqueOscuro = css.slice(css.indexOf('@media screen'), css.indexOf(':focus-visible'));
const bloqueClaro = css.slice(css.indexOf('--m-fondo: #fff'), css.indexOf('@media screen'));
const definidas = (t) => new Set([...t.matchAll(/(--[a-z][\w-]*)\s*:/g)].map((m) => m[1]));

test('el script del <head> y lib/tema.ts usan la misma clave', () => {
  const clave = leer('lib/tema.ts').match(/CLAVE_TEMA = '([^']+)'/)?.[1];
  assert.ok(clave, 'no encuentro CLAVE_TEMA: el ancla se ha perdido');
  const script = leer('scripts/postbuild-web.mjs').match(/const SCRIPT_TEMA = `([^`]+)`/)?.[1];
  assert.ok(script, 'no encuentro SCRIPT_TEMA en postbuild-web');
  assert.ok(script.includes(`'${clave}'`), `el script no lee ${clave}: el tema se aplicaria tarde, con destello`);
  assert.ok(script.includes("'data-tema','oscuro'"), 'el script no pone data-tema');
});

test('por defecto, claro: nadie ve un cambio sin pedirlo', () => {
  assert.match(leer('lib/tema.ts'), /TEMA_DEFECTO: ThemeMode = 'light'/);
  const script = leer('scripts/postbuild-web.mjs').match(/const SCRIPT_TEMA = `([^`]+)`/)[1];
  assert.ok(!/prefers-color-scheme: dark'\)\.matches\)?\s*\|\|/.test(script), 'el script no puede ir a oscuro sin que este guardado');
  assert.ok(script.includes("m==='system'&&"), 'prefers-color-scheme solo cuenta en Automatico');
});

test('lo que se imprime sale en claro: el oscuro va dentro de @media screen', () => {
  assert.ok(/@media screen \{\s*:root\[data-tema="oscuro"\]/.test(css), 'el bloque oscuro de globals.css no esta dentro de @media screen');
  assert.ok(/@media screen \{\s*:root\[data-tema="oscuro"\]/.test(leer('components/agenda/agenda.css')), 'el bloque oscuro de agenda.css no esta dentro de @media screen');
});

test('toda variable --m-* que se usa existe', () => {
  const claro = definidas(css);
  const faltan = new Set();
  for (const f of DE_LA_APP) {
    for (const m of leer(f).matchAll(/var\((--m-[a-z0-9-]+)/g)) if (!claro.has(m[1])) faltan.add(`${m[1]} en ${f}`);
    for (const m of leer(f).matchAll(/rgb\(var\((--m-[a-z0-9-]+)\)/g)) if (!claro.has(m[1])) faltan.add(`${m[1]} en ${f}`);
  }
  assert.deepEqual([...faltan], []);
});

test('todo color del claro tiene su pareja en el oscuro', () => {
  const claro = [...definidas(bloqueClaro)].filter((v) => !['--m-curva'].includes(v));
  const oscuro = definidas(bloqueOscuro);
  assert.ok(claro.length > 30, 'no encuentro el bloque claro: el ancla se ha perdido');
  // Estos dos son iguales en los dos temas a proposito: ver --m-acento-hondo y --m-sombra-boton.
  const faltan = claro.filter((v) => !oscuro.has(v));
  assert.deepEqual(faltan, []);
});

test('alfa() solo recibe tokens con sus canales -rgb', () => {
  const web = leer('lib/designTokens.web.ts');
  const tabla = Object.fromEntries([...web.matchAll(/^\s{2}(\w+): 'var\((--[\w-]+)\)'/gm)].map((m) => [m[1], m[2]]));
  assert.ok(tabla.primary, 'no encuentro la tabla de designTokens.web.ts: el ancla se ha perdido');
  const claro = definidas(css);
  const malos = [];
  for (const f of DE_LA_APP) {
    for (const m of leer(f).matchAll(/alfa\((?:T|TOKENS|DESIGN_TOKENS|tokens)\.(\w+)/g)) {
      const v = tabla[m[1]];
      if (v && !claro.has(`${v}-rgb`)) malos.push(`${f}: alfa(${m[1]}): falta ${v}-rgb`);
    }
  }
  assert.deepEqual(malos, []);
});

test('los colores que llegan a alfa() en una variable tambien tienen sus canales', () => {
  // meta.tint, cat.color: aqui alfa() recibe un token sin que el nombre se vea en la llamada, y si
  // la variable no tiene -rgb el fondo se queda en nada, sin error y sin aviso.
  const web = leer('lib/designTokens.web.ts');
  const claro = definidas(css);
  const nombres = ['text', 'textSecondary', 'textTertiary', 'textMuted', 'primary', 'primaryHi', 'success', 'warning', 'danger', 'cyan', 'rose', 'indigo', 'purple', 'teal', 'slate'];
  for (const n of nombres) {
    const v = web.match(new RegExp(`^\\s{2}${n}: 'var\\((--[\\w-]+)\\)'`, 'm'))?.[1];
    assert.ok(v, `${n} no esta en designTokens.web.ts como variable`);
    assert.ok(claro.has(`${v}-rgb`), `falta ${v}-rgb en globals.css`);
  }
});

test('designTokens en web y en nativo tienen las mismas claves', () => {
  const claves = (t) => new Set([...t.matchAll(/^\s{2}(\w+):/gm)].map((m) => m[1]));
  const base = claves(leer('lib/tokensClaro.ts'));
  for (const k of claves(leer('lib/designTokens.web.ts'))) assert.ok(base.has(k), `${k} esta en designTokens.web.ts y no en tokensClaro.ts`);
});

test('ningun icono se queda en el negro por defecto', () => {
  // Ionicons sin color pinta negro: en claro ni se nota y en oscuro el icono desaparece.
  const malos = [];
  for (const f of DE_LA_APP.filter((x) => x.endsWith('.tsx'))) {
    if (existsSync(path.join(RAIZ, f.replace(/\.tsx$/, '.web.tsx')))) continue; // solo nativo
    for (const m of leer(f).matchAll(/<Ionicons\b[^>]*?\/>/gs)) {
      if (!/color=|\{\.\.\./.test(m[0])) malos.push(`${f}: ${m[0].slice(0, 60)}`);
    }
  }
  assert.deepEqual(malos, []);
});

// Colores a mano que se quedan, con su motivo. No es una lista de deuda: el que quiera anadir uno
// tiene que poder escribir aqui por que no vale un token.
const FIJOS = {
  'components/numeros/numeros.css': 'la bola del interruptor es blanca en los dos temas',
  'components/agenda/agenda.css': 'la bola del interruptor; y los tokens --ag-*, que viven aqui',
  'components/agenda/cita/cita.css': 'la bola del interruptor',
  'components/clientes/estilos.web.ts': 'la bola del interruptor',
  'components/config/piezas.web.tsx': 'muestra del boton del portal: blanco sobre el color del salon',
  'components/config/secciones/Datos.web.tsx': 'paleta de color del salon',
  'components/config/secciones/Directorio.web.tsx': 'marco de una vista previa publica, que es clara',
  'components/config/TabRecompensas.web.tsx': 'paleta de color de los niveles: la elige el salon',
  'components/equipo/PersonaForm.web.tsx': 'paleta de color de cada profesional',
  'components/acceso/PuertaIdentidad.web.tsx': 'blanco sobre el color de cada profesional',
  'components/clientes/ColorTryOnModal.web.tsx': 'colores de pelo: son el dato',
  'components/clientes/InstagramPostModal.web.tsx': 'dibuja en un canvas que se exporta',
  'lib/tienda/prepararFoto.web.ts': 'fondo de una foto que se sube: un JPEG no tiene transparencia',
  'components/informes/exportarInforme.web.ts': 'ventana de impresion: papel blanco',
  'components/agenda/ui/atomos.web.tsx': 'codigo sin usar salvo norm(): sale con el proximo barrido',
  'components/agenda/ui/Icon.web.tsx': 'color por defecto que nadie usa: siempre llega uno',
  'app/(tabs)/presupuestos.web.tsx': 'color del PDF del salon',
  'app/globals.css': 'los tokens viven aqui',
};

test('no vuelven los colores a mano', () => {
  const hex = /#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b(?![\w-])/;
  const malos = [];
  for (const f of DE_LA_APP) {
    if (!(/\.web\.tsx?$/.test(f) || f.endsWith('.css'))) continue;
    if (FIJOS[f]) continue;
    leer(f).split('\n').forEach((l, i) => {
      // Un comentario no pinta nada, y &#039; no es un color.
      const codigo = l.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '');
      if (hex.test(codigo) && !/&#\d/.test(codigo)) malos.push(`${f}:${i + 1}: ${l.trim().slice(0, 90)}`);
    });
  }
  assert.deepEqual(malos, [], 'Usa un token de lib/designTokens o una variable --m-*. Si de verdad es fijo, dilo en FIJOS.');
});
