// LO QUE SE DICE DE UN RIVAL Y DE UN SALON TIENE QUE SER VERDAD.
//
// POR QUE EXISTE (6 nov 2026)
// Las comparativas decian que Booksy cobraba por cada cita (no lo hace), que Treatwell cobraba
// un 35% (publica un 25%), que nadie mas tenia reposos, fichaje ni VeriFactu (sus webs lo
// listan) y que Fresha era "gratuito falso". Y el generador SEO inventaba en cada ciudad un
// "Salon Oficial Mecha Partner" con un 4,9 y 128 resenas, con un solo salon real en el
// directorio. Eso es competencia desleal y resenas falsas, no un error de copy.
//
// La regla 5 del CLAUDE.md ya lo prohibia y los tests lo miraban, pero sobre HTML versionado:
// las paginas generadas estan en .gitignore y se les escapaban. Este vigilante mira las FUENTES
// (generadores, prompts, base de conocimiento) y prueba la SALIDA real del generador.
//
// Los precios ajenos caducan solos: pasados 6 meses desde COMPARATIVAS_REVISADAS avisa.

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { RAIZ, hallazgo } from './nucleo.mjs';

export const FUENTES = [
  'scripts/seo/pages.mjs',
  'scripts/seo/guias.mjs',
  'scripts/seo/generate-seo-pages.mjs',
  'scripts/seo/generate-city-pages.mjs',
  'scripts/seo/services-data.mjs',
  'scripts/seo/data.mjs',
  'web/index.html',
  'web/calculadora-ahorro-comisiones.html',
  'web/carta-comercial.html',
  'web/especificaciones.html',
  'web/llms.txt',
  'web/llms-full.txt',
  'supabase/functions/chispa-dudas-demo/kb.md',
  'supabase/functions/chispa-dudas-demo/kb.ts',
  'supabase/functions/chispa-landing/index.ts',
];

export const PROHIBIDO = [
  {
    clave: 'treatwell-35',
    re: /35\s?%[^.\n]{0,80}treatwell|treatwell[^.\n]{0,80}35\s?%/i,
    porque: 'Treatwell publica un 25% por cliente nuevo.',
  },
  {
    clave: 'booksy-por-cita',
    re: /booksy[^.\n]{0,60}(comisi[oó]n por cita|cobra por cada|por cada (cita|reserva))/i,
    porque: 'Booksy no cobra por reserva: solo el 30% de la primera visita con Boost, que es opcional.',
  },
  {
    clave: 'gratuito-falso',
    re: /gratuito falso|comisiones (variables )?abusivas|impuesto oculto/i,
    porque: 'Es denigrar, no comparar (art. 9 de la Ley 3/1991).',
  },
  {
    clave: 'rival-obliga-pasarela',
    re: /(booksy|fresha)[^.\n]{0,40}te obligan?/i,
    porque: 'No se ha comprobado y sus webs no lo dicen.',
  },
  {
    clave: 'valoracion-inventada',
    re: /ratingValue:\s*[\d.]+|reviewCount:\s*\d|\.valoracion \|\| \d|\.resenas \|\| \d|clientas satisfechas|Certificado Mecha|Sal[oó]n Oficial Mecha/i,
    porque: 'Las valoraciones salen de resenas reales o no salen (regla 5 del CLAUDE.md).',
  },
  {
    clave: 'telefono-inventado',
    re: /\+34 910 00 00 00|\+34 981 23 45 67/,
    porque: 'Un telefono que no es de nadie en una ficha publica.',
  },
  {
    clave: 'mecha-lider',
    re: /(software|marketplace)[^.\n]{0,70}\bl[ií]der\b/i,
    porque: 'No hay ningun dato que lo sostenga: en el directorio hay un salon.',
  },
  {
    clave: 'verifactu-incluido',
    re: /facturaci[oó]n verifactu/i,
    porque: 'Mecha no envia nada a la AEAT: lo que hay es un libro de tickets encadenado.',
  },
  {
    clave: 'cobro-con-el-movil',
    re: /(?<!\bno )(soporta|cobras|puedes cobrar)[^.\n]{0,80}(tap to pay|\bNFC\b)/i,
    porque: 'La app no tiene Tap to Pay: solo existe la parte del servidor. En el local se cobra por QR o con datafono.',
  },
  {
    clave: 'profesionales-ilimitados',
    re: /profesionales ilimitados|con 20 profesionales/i,
    porque: 'El limite por defecto son 15 (limite_negocio).',
  },
];

/** Busca lo prohibido en un texto. Exportado para poder probarlo. */
export function analizarTexto(texto, rel) {
  const fuera = [];
  for (const { clave, re, porque } of PROHIBIDO) {
    const m = re.exec(texto);
    if (!m) continue;
    fuera.push(
      hallazgo({
        clave: `claims-competencia/${clave}:${rel.replace(/[^\w]+/g, '-')}`,
        nivel: 'bloqueante',
        ambito: 'vigilancia',
        titulo: `${rel} afirma algo que no se puede sostener: "${m[0].slice(0, 70)}"`,
        detalle: `${porque} Regla: ver scripts/vigilantes/claims-competencia.mjs.`,
        fichero: rel,
        linea: texto.slice(0, m.index).split('\n').length,
      }),
    );
  }
  return fuera;
}

/** Aviso si las tarifas ajenas llevan demasiado sin comprobarse. */
export function revisionCaducada(fecha, hoy = new Date()) {
  const dias = (hoy.getTime() - new Date(fecha).getTime()) / 86_400_000;
  if (dias <= 183) return [];
  return [
    hallazgo({
      clave: 'claims-competencia/revision-caducada',
      nivel: 'aviso',
      ambito: 'vigilancia',
      titulo: `Las tarifas de los competidores se comprobaron por ultima vez el ${fecha}`,
      detalle:
        'Un precio ajeno caduca solo. Revisa scripts/seo/pages.mjs contra sus webs y actualiza ' +
        'COMPARATIVAS_REVISADAS, y con ella la calculadora de ahorro.',
      fichero: 'scripts/seo/pages.mjs',
    }),
  ];
}

async function ejecutar() {
  const fuera = [];
  for (const rel of FUENTES) {
    const ruta = path.join(RAIZ, rel);
    if (existsSync(ruta)) fuera.push(...analizarTexto(readFileSync(ruta, 'utf8'), rel));
  }
  const { COMPARATIVAS_REVISADAS } = await import('../seo/pages.mjs');
  return [...fuera, ...revisionCaducada(COMPARATIVAS_REVISADAS)];
}

export default {
  nombre: 'claims-competencia',
  ambito: 'vigilancia',
  descripcion:
    'Nada inventado sobre los rivales ni sobre los salones: ni tarifas falsas, ni valoraciones, ni telefonos',
  ejecutar,
};
