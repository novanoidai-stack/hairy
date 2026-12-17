// Envuelve en voz('…','…') los textos con «clienta(s)». Se uso una vez (17 dic 2026) para
// los 369 que habia; queda por si entra otra tanda grande. Lo normal es escribir la pareja
// a mano: el vigilante `voz` avisa del que se quede sin ella.
//
//   node scripts/voz/aplicar.mjs proponer <pares.tsv> [decisiones.json]
//   node scripts/voz/aplicar.mjs aplicar  <decisiones.json>
//
// `proponer` no toca nada: escribe cada texto con la forma masculina que saldria, para
// leerlas TODAS antes. Las reglas de `masc()` solo proponen; lo que vale es lo revisado.
// decisiones.json: { "porTexto": { "<texto>": "<masculino>" | null }, "porSitio": { "f:l:c": ... },
//   "retoques": [["un cliente nueva", "un cliente nuevo"], ...] }
// (null = no se envuelve; en porSitio, true = envolver aunque parezca un identificador;
//  los retoques se pasan sobre la propuesta masculina, para las concordancias que la regla no ve).
import ts from 'typescript';
import fs from 'node:fs';
import path from 'node:path';
import { ficherosDe, textosDe, RE_VOZ } from './escaner.mjs';

const raiz = process.cwd();
const [, , orden, a1, a2] = process.argv;

// --- La propuesta ------------------------------------------------------------

const ADJ = { nueva: 'nuevo', nuevas: 'nuevos', misma: 'mismo', sola: 'solo', primera: 'primer', 'próxima': 'próximo', 'última': 'último', 'últimas': 'últimos', mejores: 'mejores', siguiente: 'siguiente' };
const DET = { la: 'el', una: 'un', esta: 'este', esa: 'ese', otra: 'otro', las: 'los', unas: 'unos', estas: 'estos', esas: 'esos', otras: 'otros', ninguna: 'ningún', alguna: 'algún', algunas: 'algunos', muchas: 'muchos', pocas: 'pocos', demasiadas: 'demasiados', 'cuántas': 'cuántos', cuantas: 'cuantos', todas: 'todos', tantas: 'tantos', varias: 'varios' };
const POST = { nueva: 'nuevo', nuevas: 'nuevos', bloqueada: 'bloqueado', bloqueadas: 'bloqueados', importadas: 'importados', antiguas: 'antiguos', anonimizadas: 'anonimizados', vinculada: 'vinculado', creada: 'creado', concreta: 'concreto', dormidas: 'dormidos', perdidas: 'perdidos', inactivas: 'inactivos' };

function comoEra(original, nuevo) {
  if (!original || !nuevo) return nuevo;
  if (original.length > 1 && original === original.toUpperCase() && /[A-ZÁÉÍÓÚ]/.test(original)) return nuevo.toUpperCase();
  if (original[0] !== original[0].toLowerCase()) return nuevo[0].toUpperCase() + nuevo.slice(1);
  return nuevo;
}

const W = '[\\p{L}]+';
export function masc(s) {
  let t = s;
  // a la / de la + clienta
  t = t.replace(/\b(a|de) la (clienta)\b/giu, (m, prep, c) => `${comoEra(prep, prep.toLowerCase() === 'a' ? 'al' : 'del')} ${comoEra(c, 'cliente')}`);
  // todas (las|tus|sus|mis) clientas
  t = t.replace(/\b(todas) (las|tus|sus|mis) (clientas)\b/giu, (m, a, b, c) => `${comoEra(a, 'todos')} ${b.toLowerCase() === 'las' ? comoEra(b, 'los') : b} ${comoEra(c, 'clientes')}`);
  // determinante + adjetivo + clienta(s)
  t = t.replace(new RegExp(`\\b(${Object.keys(DET).join('|')}) (${W}) (clientas?)\\b`, 'giu'), (m, d, adj, c) => {
    const a = ADJ[adj.toLowerCase()];
    if (!a) return m;
    return `${comoEra(d, DET[d.toLowerCase()])} ${comoEra(adj, a)} ${comoEra(c, c.toLowerCase() === 'clienta' ? 'cliente' : 'clientes')}`;
  });
  // determinante + clienta(s)
  t = t.replace(new RegExp(`\\b(${Object.keys(DET).join('|')}) (clientas?)\\b`, 'giu'), (m, d, c) =>
    `${comoEra(d, DET[d.toLowerCase()])} ${comoEra(c, c.toLowerCase() === 'clienta' ? 'cliente' : 'clientes')}`);
  // adjetivo + clienta(s)
  t = t.replace(new RegExp(`\\b(${Object.keys(ADJ).join('|')}) (clientas?)\\b`, 'giu'), (m, adj, c) =>
    `${comoEra(adj, ADJ[adj.toLowerCase()])} ${comoEra(c, c.toLowerCase() === 'clienta' ? 'cliente' : 'clientes')}`);
  // clienta(s) + adjetivo
  t = t.replace(new RegExp(`\\b(clientas?) (${Object.keys(POST).join('|')})\\b`, 'giu'), (m, c, adj) =>
    `${comoEra(c, c.toLowerCase() === 'clienta' ? 'cliente' : 'clientes')} ${comoEra(adj, POST[adj.toLowerCase()])}`);
  t = t.replace(/\bclientas\b/giu, (c) => comoEra(c, 'clientes'));
  t = t.replace(/\bclienta\b/giu, (c) => comoEra(c, 'cliente'));
  return t;
}

// --- Como se escribe cada pareja --------------------------------------------

const comilla = (s) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`;

// La plantilla en masculino: `masc` sobre lo escrito, y los huecos tal cual salvo los textos
// con «clienta» que lleven dentro.
function plantillaMasc(nodo, sf, src) {
  const ini = nodo.getStart(sf);
  let fuente = src.slice(ini, nodo.getEnd());
  const cortes = [];
  for (const interno of [...nodo.getChildren(sf)].length ? recogeInternos(nodo, sf) : []) cortes.push(interno);
  // De atras adelante, para no mover las posiciones.
  const piezas = [];
  const anota = (n) => piezas.push({ a: n.getStart(sf) - ini, b: n.getEnd() - ini });
  anota(nodo.head);
  for (const s of nodo.templateSpans) anota(s.literal);
  for (const n of cortes) anota(n);
  piezas.sort((x, y) => y.a - x.a);
  for (const p of piezas) fuente = fuente.slice(0, p.a) + masc(fuente.slice(p.a, p.b)) + fuente.slice(p.b);
  return fuente;
}
function recogeInternos(nodo, sf) {
  const acc = [];
  const baja = (n) => {
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && RE_VOZ.test(n.text)) acc.push(n);
    ts.forEachChild(n, baja);
  };
  for (const s of nodo.templateSpans) baja(s.expression);
  return acc;
}

// Lo que se lee de un sitio: F (como esta) y M (propuesta), en la forma en que se escribiran.
function pareja(t, sf, src) {
  const n = t.nodo;
  if (t.clase === 'jsx-texto') {
    const crudo = n.text;
    const nucleo = crudo.trim().replace(/\s*\n\s*/g, ' ');
    return { f: nucleo, m: masc(nucleo), forma: 'texto' };
  }
  if (t.clase === 'jsx-atributo') return { f: n.text, m: masc(n.text), forma: 'texto' };
  if (t.clase === 'plantilla-con-huecos') {
    return { f: src.slice(n.getStart(sf), n.getEnd()), m: plantillaMasc(n, sf, src), forma: 'fuente' };
  }
  const fuente = src.slice(n.getStart(sf), n.getEnd());
  return { f: fuente, m: masc(fuente), forma: 'fuente' };
}

function edicion(t, sf, src, m) {
  const n = t.nodo;
  if (t.clase === 'jsx-texto') {
    const ini = n.getFullStart();
    const crudo = src.slice(ini, n.getEnd());
    const delante = crudo.match(/^\s*/)[0];
    const detras = crudo.match(/\s*$/)[0];
    const nucleo = crudo.trim().replace(/\s*\n\s*/g, ' ');
    if (/&[a-z#0-9]+;/i.test(nucleo)) throw new Error(`entidad HTML en JSX, a mano: ${nucleo}`);
    return { a: ini, b: n.getEnd(), texto: `${delante}{voz(${comilla(nucleo)}, ${comilla(m)})}${detras}` };
  }
  if (t.clase === 'jsx-atributo') {
    return { a: n.getStart(sf), b: n.getEnd(), texto: `{voz(${comilla(n.text)}, ${comilla(m)})}` };
  }
  const f = src.slice(n.getStart(sf), n.getEnd());
  return { a: n.getStart(sf), b: n.getEnd(), texto: `voz(${f}, ${m})` };
}

function leeDecisiones(ruta) {
  if (!ruta || !fs.existsSync(ruta)) return { porTexto: {}, porSitio: {}, retoques: [] };
  const d = JSON.parse(fs.readFileSync(ruta, 'utf8'));
  return { porTexto: d.porTexto ?? {}, porSitio: d.porSitio ?? {}, retoques: d.retoques ?? [] };
}

// Que se hace con un texto: { hacer: bool, m, motivo }
function decide(t, par, sitio, dec) {
  if (t.envuelto) return { hacer: false, motivo: 'ya-envuelto' };
  let hacer = !t.saltar;
  let motivo = t.saltar ?? '';
  let m = par.m;
  for (const [de, a] of dec.retoques) m = m.split(de).join(a);
  const porSitio = Object.prototype.hasOwnProperty.call(dec.porSitio, sitio) ? dec.porSitio[sitio] : undefined;
  const porTexto = Object.prototype.hasOwnProperty.call(dec.porTexto, par.f) ? dec.porTexto[par.f] : undefined;
  for (const d of [porTexto, porSitio]) {
    if (d === undefined) continue;
    if (d === null) { hacer = false; motivo = 'decidido-no'; } else if (d === true) { hacer = true; motivo = ''; } else { hacer = true; motivo = ''; m = d; }
  }
  return { hacer, m, motivo };
}

function rutaDeImport(rel, src) {
  if (!rel.startsWith('lib/')) return '@/lib/negocio/voz';
  let r = path.posix.relative(path.posix.dirname(rel), 'lib/negocio/voz');
  if (!r.startsWith('.')) r = `./${r}`;
  // Las librerias que tambien cargan las edge functions importan con extension.
  return /from '\.[^']*\.ts'/.test(src) ? `${r}.ts` : r;
}

function conImport(rel, src, sf) {
  if (/import \{[^}]*\bvoz\b[^}]*\} from '[^']*negocio\/voz(\.ts)?'/.test(src)) return src;
  const linea = `import { voz } from '${rutaDeImport(rel, src)}';\n`;
  let fin = 0;
  for (const st of sf.statements) if (ts.isImportDeclaration(st)) fin = st.getEnd();
  if (!fin) {
    // Sin imports: tras los comentarios de cabecera.
    const primero = sf.statements[0];
    const pos = primero ? primero.getStart(sf) : 0;
    return src.slice(0, pos) + linea + '\n' + src.slice(pos);
  }
  const salto = src.indexOf('\n', fin);
  return src.slice(0, salto + 1) + linea + src.slice(salto + 1);
}

// --- Ordenes -----------------------------------------------------------------

if (orden === 'proponer') {
  const dec = leeDecisiones(a2);
  const filas = [];
  let n = 0;
  for (const rel of ficherosDe(raiz)) {
    const src = fs.readFileSync(path.join(raiz, rel), 'utf8');
    if (!RE_VOZ.test(src)) continue;
    const { sf, textos } = textosDe(rel, src);
    for (const t of textos) {
      const par = pareja(t, sf, src);
      const sitio = `${rel}:${t.linea}:${t.columna}`;
      const d = decide(t, par, sitio, dec);
      n++;
      filas.push([d.hacer ? 'VOZ' : `no(${d.motivo})`, sitio, t.clase, par.f.replace(/\n/g, '⏎'), (d.m ?? '').replace(/\n/g, '⏎')].join('\t'));
    }
  }
  fs.writeFileSync(a1, filas.join('\n') + '\n');
  console.log(`${n} textos · ${filas.filter((f) => f.startsWith('VOZ')).length} se envuelven · ${filas.filter((f) => f.startsWith('no(')).length} no`);
} else if (orden === 'aplicar') {
  const dec = leeDecisiones(a1);
  let ficheros = 0; let sitios = 0;
  for (const rel of ficherosDe(raiz)) {
    const ruta = path.join(raiz, rel);
    const src = fs.readFileSync(ruta, 'utf8');
    if (!RE_VOZ.test(src)) continue;
    const { sf, textos } = textosDe(rel, src);
    const eds = [];
    for (const t of textos) {
      const par = pareja(t, sf, src);
      const d = decide(t, par, `${rel}:${t.linea}:${t.columna}`, dec);
      if (!d.hacer) continue;
      if (d.m === par.f) continue; // la misma en las dos voces: no hay nada que elegir
      eds.push(edicion(t, sf, src, d.m));
    }
    if (!eds.length) continue;
    eds.sort((x, y) => y.a - x.a);
    let nuevo = src;
    for (const e of eds) nuevo = nuevo.slice(0, e.a) + e.texto + nuevo.slice(e.b);
    const sf2 = ts.createSourceFile(rel, nuevo, ts.ScriptTarget.Latest, true);
    nuevo = conImport(rel, nuevo, sf2);
    fs.writeFileSync(ruta, nuevo);
    ficheros++; sitios += eds.length;
  }
  console.log(`${sitios} textos envueltos en ${ficheros} ficheros`);
} else {
  console.error('uso: aplicar.mjs proponer <pares.tsv> [decisiones.json] | aplicar <decisiones.json>');
  process.exit(2);
}
