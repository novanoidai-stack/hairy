// El buscador de la ayuda. Sin tildes y por palabras: «como cancelo cita» y «anular cita»
// tienen que encontrar lo mismo, y la pregunta pesa mas que el texto.

import type { Respuesta } from './respuestas';

const VACIAS = new Set(['como', 'que', 'donde', 'cual', 'cuando', 'quien', 'puedo', 'quiero', 'para', 'por', 'una', 'uno', 'unos', 'unas', 'los', 'las', 'del', 'con', 'mis', 'mi', 'hay', 'hacer', 'esta', 'este', 'de', 'la', 'el', 'en', 'y', 'a', 'me', 'se', 'lo', 'al', 'es']);

export function normalizar(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

// Sin plurales ni conjugacion a la vista: «citas» y «cita», «cancelo» y «cancelar».
const raiz = (p: string) => (p.length > 5 ? p.slice(0, 5) : p.length > 3 ? p.slice(0, p.length - 1) : p);

export function palabrasDe(consulta: string): string[] {
  return normalizar(consulta).split(' ').filter((p) => p.length > 1 && !VACIAS.has(p));
}

function puntos(r: Respuesta, palabras: string[]): number {
  const pregunta = normalizar(r.pregunta);
  const claves = normalizar(r.claves);
  const texto = normalizar(r.respuesta);
  let total = 0;
  let halladas = 0;
  for (const p of palabras) {
    const q = raiz(p);
    const enPregunta = pregunta.includes(q);
    const enClaves = claves.includes(q);
    const enTexto = texto.includes(q);
    if (enPregunta) total += 6;
    if (enClaves) total += 4;
    if (enTexto) total += 1;
    if (enPregunta || enClaves || enTexto) halladas++;
  }
  // Con varias palabras se exige que encajen la mayoria: «cobrar señal» no es «cobrar».
  if (palabras.length > 1 && halladas < Math.ceil(palabras.length / 2)) return 0;
  return total + halladas * 3;
}

export function buscarAyuda(consulta: string, respuestas: Respuesta[], limite = 8): Respuesta[] {
  const palabras = palabrasDe(consulta);
  if (palabras.length === 0) return [];
  return respuestas
    .map((r) => ({ r, p: puntos(r, palabras) }))
    .filter((x) => x.p > 0)
    .sort((a, b) => b.p - a.p)
    .slice(0, limite)
    .map((x) => x.r);
}
