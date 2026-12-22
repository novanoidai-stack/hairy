import test from 'node:test';
import assert from 'node:assert/strict';
import vigilante, { auditar, auditarDatos, auditarLocal, esCandidato, normalizar } from './voz.mjs';
import { textosDe, LOCAL } from '../voz/escaner.mjs';

const candidatosDe = (rel, src) =>
  textosDe(rel, src).textos.filter(esCandidato).map((t) => ({ fichero: rel, texto: t.texto, linea: t.linea }));

test('caza un texto de pantalla escrito a pelo', () => {
  const src = `export function A() { return <p>Sin clienta</p>; }`;
  const h = auditar(candidatosDe('components/a.web.tsx', src), []);
  assert.equal(h.length, 1);
  assert.equal(h[0].nivel, 'bloqueante');
  assert.match(h[0].titulo, /Sin clienta/);
});

test('lo que va por voz() no es un hallazgo, tampoco con el alias', () => {
  const src = `
    import { voz } from '@/lib/negocio/voz';
    import { voz as vozNegocio } from '@/lib/negocio/voz';
    export const a = voz('Nueva clienta', 'Nuevo cliente');
    export const b = vozNegocio(\`Tienes \${3} clientas\`, \`Tienes \${3} clientes\`);
    export function C() { return <button aria-label={voz('Cambiar clienta', 'Cambiar cliente')}>{voz('Clienta', 'Cliente')}</button>; }`;
  assert.deepEqual(auditar(candidatosDe('components/a.web.tsx', src), []), []);
});

test('cadenas, plantillas y atributos: las tres formas de escribirlo', () => {
  const src = `
    export const a = 'Escribe el nombre de la clienta.';
    export const b = (n: number) => \`En cola: \${n} clientas\`;
    export function C() { return <input placeholder="Nombre de la clienta" />; }`;
  assert.equal(auditar(candidatosDe('components/a.web.tsx', src), []).length, 3);
});

test('lo que nadie lee en pantalla no cuenta', () => {
  const src = `
    // una clienta en un comentario
    type Paso = 'clientas' | 'equipo';
    export const x = { clientas: 1, tipo: 'clienta', sinonimos: ['clientas', 'fichas'], claves: ['mis clientas'] };
    export function f(p: string) { if (p === 'clientas') return 1; switch (p) { case 'clienta': return 2; } return 0; }
    export function C() { return <div className="fila-clienta" data-testid="clienta" />; }`;
  assert.deepEqual(auditar(candidatosDe('components/a.web.tsx', src), []), []);
});

test('una palabra suelta en minusculas se mira: puede ser lo que se pinta', () => {
  // contar(3, 'clienta') pinta «3 clientas». Parece un identificador y no lo es.
  const src = `export const t = contar(3, 'clienta');`;
  assert.equal(auditar(candidatosDe('components/a.web.tsx', src), []).length, 1);
});

test('una excepcion vale las veces que dice y ni una mas', () => {
  const src = `export const a = useLectura('clientas'); export const b = useLectura('clientas');`;
  const c = candidatosDe('lib/a.ts', src);
  assert.deepEqual(auditar(c, [{ fichero: 'lib/a.ts', texto: 'clientas', veces: 2, porque: 'id' }]), []);
  const corto = auditar(c, [{ fichero: 'lib/a.ts', texto: 'clientas', veces: 1, porque: 'id' }]);
  assert.equal(corto.length, 1);
  assert.equal(corto[0].nivel, 'bloqueante');
});

test('la excepcion es de su fichero: no tapa el mismo texto en otro', () => {
  const c = candidatosDe('lib/b.ts', `export const a = pinta('clientas');`);
  assert.equal(auditar(c, [{ fichero: 'lib/a.ts', texto: 'clientas', veces: 1, porque: 'id' }]).filter((h) => h.nivel === 'bloqueante').length, 1);
});

test('una excepcion que sobra avisa: es un agujero abierto', () => {
  const h = auditar([], [{ fichero: 'lib/a.ts', texto: 'clientas', veces: 1, porque: 'id' }]);
  assert.equal(h.length, 1);
  assert.equal(h[0].nivel, 'aviso');
});

test('un prompt largo se reconoce por como empieza', () => {
  const src = 'export const p = `Pregunta del equipo sobre una clienta concreta.\n  Su id es ${1}. Responde corto.`;';
  const c = candidatosDe('lib/a.ts', src);
  assert.equal(c.length, 1);
  assert.deepEqual(auditar(c, [{ fichero: 'lib/a.ts', texto: 'Pregunta del equipo sobre una clienta', veces: 1, porque: 'prompt' }]), []);
  assert.equal(normalizar('  a \n  b '), 'a b');
});

test('el repo esta limpio: ni un texto a pelo ni una excepcion de mas', async () => {
  assert.deepEqual(await vigilante.ejecutar(), []);
});

test('«salón» a pelo es un hallazgo; con local(), como llamada o como etiqueta, no', () => {
  const sueltos = (src) => auditarLocal(textosDe('components/a.web.tsx', src, LOCAL).textos.filter((t) => !t.envuelto && !t.saltar)
    .map((t) => ({ fichero: 'components/a.web.tsx', texto: t.texto, linea: t.linea })));
  const h = sueltos("export const a = 'Horario del salón'; export function B() { return <p title=\"Tu salón\">El salón está cerrado</p>; }");
  assert.equal(h.length, 3);
  assert.ok(h.every((x) => x.nivel === 'bloqueante'));
  assert.deepEqual(sueltos(`
    export const a = local('Horario del salón');
    export const b = (n: string) => local\`\${n} no está en el salón\`;
    export const c = voz(local('Las clientas del salón'), local('Los clientes del salón'));
    export const ruta = '/(tabs)/salon';
    export function D() { return <p>{local('El salón está cerrado')}</p>; }`), []);
});

test('una etiqueta que se guarda en la base de datos no pasa por local()', () => {
  const de = (src) => auditarDatos(textosDe('lib/a.ts', src, LOCAL).textos.map((t) => ({ fichero: 'lib/a.ts', texto: t.texto, linea: t.linea, envuelto: t.envuelto })));
  const h = de("export const TAG = local('Reseñó salón');");
  assert.equal(h.length, 1);
  assert.equal(h[0].nivel, 'bloqueante');
  assert.deepEqual(de("export const TAG = 'Reseñó salón'; export const a = local('Del salón');"), []);
});
