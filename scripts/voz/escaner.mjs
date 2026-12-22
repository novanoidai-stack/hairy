// Encuentra los textos que ve la persona y que hablan de «clienta(s)»: los que tienen que
// llevar su pareja en `voz('…clienta…', '…cliente…')`. Y, con LOCAL, los que dicen «salón», que van
// en `local('…salón…')`. Lo comparten el vigilante (scripts/vigilantes/voz.mjs) y la herramienta que
// los envolvio la primera vez (aplicar.mjs).
import ts from 'typescript';
import fs from 'node:fs';
import path from 'node:path';

export const RE_VOZ = /\bclientas?\b/i;

// Lo mismo para el nombre del sitio. Sin acento no es un texto: son rutas y columnas («/salon»).
export const LOCAL = { re: /(^|[^\p{L}])(salón|salones)(?!\p{L})/iu, nombres: new Set(['local']) };

export const CARPETAS = ['app', 'components', 'lib'];

// Fuera: el portal publico habla al cliente final de tu, las pruebas no se pintan y el
// propio modulo de voz tiene las dos formas escritas.
export function seMira(rel) {
  if (!/\.(ts|tsx)$/.test(rel) || rel.endsWith('.d.ts')) return false;
  if (/\.(test|spec)\.tsx?$/.test(rel)) return false;
  if (rel.startsWith('components/portal/') || rel.startsWith('lib/negocio/')) return false;
  return true;
}

export function ficherosDe(raiz) {
  const fuera = [];
  const anda = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== 'node_modules') anda(p); continue; }
      const rel = path.relative(raiz, p).split(path.sep).join('/');
      if (seMira(rel)) fuera.push(rel);
    }
  };
  for (const c of CARPETAS) if (fs.existsSync(path.join(raiz, c))) anda(path.join(raiz, c));
  return fuera.sort();
}

// Atributos que no se leen: identificadores, rutas, clases.
const ATRIBUTOS_MUDOS = new Set([
  'key', 'testID', 'id', 'name', 'className', 'href', 'to', 'nativeID', 'type', 'role', 'htmlFor',
  'accessibilityRole', 'data-testid', 'data-id', 'style', 'src', 'target', 'rel',
]);

// Propiedades cuyo valor se busca, no se pinta.
const PROPIEDADES_MUDAS = new Set(['sinonimos', 'claves', 'id', 'key', 'clave', 'tipo', 'ruta', 'href', 'icono', 'tabla', 'evento']);

const PARECE_IDENTIFICADOR = /^[a-z0-9_\-:./#?=&]+$/;

// `vozNegocio` es el alias para los ficheros donde `voz` ya es otra cosa (el dictado).
const NOMBRES_DE_VOZ = new Set(['voz', 'vozNegocio']);

function dentroDe(n, nombres) {
  for (let p = n.parent; p; p = p.parent) {
    if (ts.isCallExpression(p) && ts.isIdentifier(p.expression) && nombres.has(p.expression.text)) return true;
  }
  return false;
}

function propiedadQueLoContiene(n) {
  for (let p = n.parent; p; p = p.parent) {
    if (ts.isPropertyAssignment(p)) return p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) ? p.name.text : null;
    if (ts.isFunctionLike(p) || ts.isCallExpression(p) || ts.isJsxElement(p)) return null;
  }
  return null;
}

// Por que un texto NO es de los que se pintan. null = se pinta.
function motivoParaSaltar(n, texto) {
  const p = n.parent;
  if (!p) return null;
  if (ts.isPropertyAssignment(p) && p.name === n) return 'clave';
  if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isExternalModuleReference(p)) return 'import';
  if (ts.isLiteralTypeNode(p)) return 'tipo';
  if (ts.isCaseClause(p)) return 'case';
  if (ts.isElementAccessExpression(p) && p.argumentExpression === n) return 'indice';
  if (ts.isEnumMember(p)) return 'enum';
  if (ts.isBinaryExpression(p) && [
    ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken,
    ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken,
  ].includes(p.operatorToken.kind)) return 'comparacion';
  if (ts.isJsxAttribute(p) && ATRIBUTOS_MUDOS.has(p.name.getText())) return 'atributo-mudo';
  if (ts.isCallExpression(p) && ts.isImportKeyword?.(p.expression)) return 'import';
  const prop = propiedadQueLoContiene(n);
  if (prop && PROPIEDADES_MUDAS.has(prop)) return `propiedad-${prop}`;
  if (PARECE_IDENTIFICADOR.test(texto.trim())) return 'identificador';
  return null;
}

// Devuelve cada texto con «clienta» del fichero:
//   { nodo, clase, texto, envuelto, saltar, linea, columna, internos }
// `envuelto` = ya va dentro de voz(). `saltar` = motivo por el que no es texto que se pinta.
export function textosDe(rel, src, { re = RE_VOZ, nombres = NOMBRES_DE_VOZ } = {}) {
  const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, true, rel.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const fuera = [];
  const apunta = (nodo, clase, texto, internos = []) => {
    const { line, character } = sf.getLineAndCharacterOfPosition(nodo.getStart(sf));
    fuera.push({
      nodo, clase, texto, internos,
      envuelto: dentroDe(nodo, nombres),
      saltar: clase === 'jsx-texto' ? null : motivoParaSaltar(nodo, texto),
      linea: line + 1, columna: character + 1,
    });
  };
  const literalesDentro = (n, acc) => {
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && re.test(n.text)) acc.push(n);
    ts.forEachChild(n, (h) => literalesDentro(h, acc));
    return acc;
  };
  const visita = (n) => {
    if (ts.isJsxText(n)) {
      if (re.test(n.text)) apunta(n, 'jsx-texto', n.text);
      return;
    }
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
      if (re.test(n.text)) {
        apunta(n, n.parent && ts.isJsxAttribute(n.parent) ? 'jsx-atributo' : ts.isStringLiteral(n) ? 'cadena' : 'plantilla', n.text);
      }
      return;
    }
    if (ts.isTemplateExpression(n) && !(n.parent && ts.isTaggedTemplateExpression(n.parent))) {
      const trozos = [n.head.text, ...n.templateSpans.map((s) => s.literal.text)].join('\u0000');
      if (re.test(trozos)) {
        // Lo de dentro de los huecos viaja con la plantilla: no se cuenta dos veces.
        const internos = [];
        for (const s of n.templateSpans) literalesDentro(s.expression, internos);
        apunta(n, 'plantilla-con-huecos', trozos.replace(/\u0000/g, '${…}'), internos);
        return;
      }
    }
    ts.forEachChild(n, visita);
  };
  visita(sf);
  return { sf, textos: fuera };
}
