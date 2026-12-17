// EL VOCABULARIO DEL NEGOCIO: nadie escribe «clienta» a pelo.
//
// POR QUE EXISTE (17 dic 2026)
// Mecha hablaba siempre de «clientas». Una barberia leia «Tus clientas», «Sin clienta»,
// «Clienta bloqueada» en cada pantalla. Desde el modo barberia, todo texto que ve la
// persona y que cambia con el genero va por `voz('…clienta…', '…cliente…')`
// (lib/negocio/voz.ts), que elige segun el perfil del negocio (lib/negocio/perfil.ts).
//
// Eran 310 textos en 108 ficheros. El dia que alguien anada el 311 escribiendo
// 'Nueva clienta' a pelo, una barberia vuelve a leer «clienta» en esa pantalla y nadie
// se entera: no falla ningun test ni ningun tipo. Esto es lo que lo caza.
//
// QUE MIRA
// Cada cadena, plantilla y texto de JSX de app/, components/ y lib/ que contenga
// «clienta(s)» y no este dentro de una llamada a voz(). El recorrido es por AST
// (scripts/voz/escaner.mjs): comentarios, tipos, claves de objeto, comparaciones,
// `case`, atributos mudos (className, id, key…) y propiedades de busqueda (sinonimos,
// claves) no cuentan, porque nadie los lee en pantalla.
//
// Lo que SI contiene la palabra y no debe envolverse va en voz-excepciones.json CON SU
// MOTIVO: instrucciones a un modelo, CSS, identificadores. Cada excepcion dice cuantas
// veces vale en su fichero; si aparece una de mas, es un hallazgo.
//
// LO QUE NO MIRA, PARA QUE NADIE CREA QUE SI
//   - Otras palabras con genero que no llevan «clienta» («Avisada el…», «las dormidas»).
//     Las que habia el 17 dic 2026 se envolvieron a mano; una nueva no la ve nadie.
//   - components/portal/ (las paginas publicas): son otra compilacion y no conocen el
//     perfil. Alli los textos se escriben sin genero.
//   - Que el masculino este BIEN escrito. Solo que exista.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { RAIZ, leer, hallazgo, AnclaPerdida } from './nucleo.mjs';
import { ficherosDe, textosDe } from '../voz/escaner.mjs';

const EXCEPCIONES = 'scripts/vigilantes/voz-excepciones.json';
const AYUDANTE = 'lib/negocio/voz.ts';

// Lo que se compara de un texto: sin saltos ni espacios repetidos y recortado. Las
// excepciones se escriben con el principio del texto, no entero: un prompt de 2.000
// caracteres no se copia a un JSON.
export const normalizar = (t) => t.replace(/\s+/g, ' ').trim();

// Un texto sin envolver cuenta si se ve en pantalla. El escaner ya sabe que NO se ve
// (tipos, claves, comparaciones…). Lo unico que no puede saber es si una palabra suelta
// en minusculas es un identificador ('clientas' como id de un paso) o algo que se pinta
// (contar(n, 'clienta')): esas se tratan como visibles y las que son identificador van
// a la lista de excepciones.
export function esCandidato(t) {
  if (t.envuelto) return false;
  return !t.saltar || t.saltar === 'identificador';
}

// textos: [{ fichero, texto, linea }] ya filtrados por esCandidato.
// excepciones: [{ fichero, texto, veces, porque }].
export function auditar(textos, excepciones) {
  const hallazgos = [];
  const usadas = new Map(excepciones.map((e, i) => [i, 0]));

  for (const t of textos) {
    const limpio = normalizar(t.texto);
    const i = excepciones.findIndex((e, k) =>
      e.fichero === t.fichero && limpio.startsWith(normalizar(e.texto)) && usadas.get(k) < (e.veces ?? 1));
    if (i >= 0) { usadas.set(i, usadas.get(i) + 1); continue; }

    hallazgos.push(hallazgo({
      clave: `voz/sin-envolver-${t.fichero}-${limpio.slice(0, 40)}`,
      nivel: 'bloqueante',
      ambito: 'coherencia',
      titulo: `${t.fichero}:${t.linea} dice «${limpio.slice(0, 70)}» sin pasar por voz()`,
      detalle:
        'Una barberia leeria «clienta» en esta pantalla. Todo texto que ve la persona y cambia ' +
        "con el genero se escribe con las dos formas:\n\n  voz('Sin clienta', 'Sin cliente')\n\n" +
        "import { voz } from '@/lib/negocio/voz';  (en lib/, con ruta relativa)\n\n" +
        'Si NO es un texto de pantalla (instrucciones a un modelo, CSS, un identificador), ' +
        `anadelo a ${EXCEPCIONES} con su motivo.`,
      fichero: t.fichero,
      linea: t.linea,
    }));
  }

  // Una excepcion que ya no hace falta es un agujero abierto: el proximo «clienta» a pelo
  // en ese fichero pasaria por ella.
  excepciones.forEach((e, i) => {
    const sobran = (e.veces ?? 1) - usadas.get(i);
    if (sobran <= 0) return;
    hallazgos.push(hallazgo({
      clave: `voz/excepcion-de-mas-${e.fichero}-${normalizar(e.texto).slice(0, 40)}`,
      nivel: 'aviso',
      ambito: 'coherencia',
      titulo: `${EXCEPCIONES} guarda una excepcion que ya no se usa en ${e.fichero}`,
      detalle:
        `«${normalizar(e.texto).slice(0, 70)}» vale ${e.veces ?? 1} ${(e.veces ?? 1) === 1 ? 'vez' : 'veces'} ` +
        `y se ha encontrado ${usadas.get(i)}. Baja el numero o quita la excepcion.`,
      fichero: EXCEPCIONES,
    }));
  });

  return hallazgos;
}

async function ejecutar() {
  // El ayudante existe y sigue llamandose asi: si se renombra, el escaner dejaria de
  // reconocer lo envuelto y esto seria un muro de 310 falsos positivos.
  if (!/export function voz\(/.test(leer(AYUDANTE))) {
    throw new AnclaPerdida(`${AYUDANTE} ya no exporta voz(). El vigilante no sabe que cuenta como envuelto.`, {
      fichero: AYUDANTE, ancla: 'export function voz(',
    });
  }

  let excepciones;
  try {
    excepciones = JSON.parse(leer(EXCEPCIONES));
  } catch (e) {
    if (e instanceof AnclaPerdida) throw e;
    throw new AnclaPerdida(`${EXCEPCIONES} no es un JSON valido: ${e.message}`, { fichero: EXCEPCIONES, ancla: 'JSON' });
  }

  const candidatos = [];
  let envueltos = 0;
  const ficheros = ficherosDe(RAIZ);
  for (const rel of ficheros) {
    const src = readFileSync(path.join(RAIZ, rel), 'utf8');
    if (!/clienta/i.test(src)) continue;
    for (const t of textosDe(rel, src).textos) {
      if (t.envuelto) { envueltos += 1; continue; }
      if (esCandidato(t)) candidatos.push({ fichero: rel, texto: t.texto, linea: t.linea });
    }
  }

  // Sin un solo texto envuelto no hay nada que proteger: o el recorrido no encuentra los
  // ficheros o ha dejado de reconocer las llamadas. Las dos cosas son estar ciego.
  if (ficheros.length === 0 || envueltos === 0) {
    throw new AnclaPerdida(
      `El recorrido ha visto ${ficheros.length} ficheros y ${envueltos} textos dentro de voz(). Deberian ser cientos.`,
      { fichero: 'scripts/voz/escaner.mjs', ancla: 'voz(' },
    );
  }

  return auditar(candidatos, excepciones);
}

export default {
  nombre: 'voz',
  ambito: 'coherencia',
  descripcion: 'Nadie escribe «clienta» a pelo: una barberia lo leeria en pantalla',
  ejecutar,
};
