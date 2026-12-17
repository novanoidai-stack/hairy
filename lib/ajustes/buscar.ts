// Buscador de Ajustes: entiende «quiero cobrar señal», no solo la palabra exacta.
//
// Va en local y sin IA a proposito. Tiene que contestar mientras se escribe, sin coste y sin red,
// sobre un catalogo pequeno que conocemos entero. Lo que hace que entienda frases no es un modelo:
// es quitar las palabras que no dicen nada, llevar cada palabra a su raiz para que «cobrar» case
// con «cobro», y los sinonimos de lib/ajustes/registro.ts, escritos con las palabras del salon.

import { AJUSTES, GRUPOS, SECCIONES, ajusteDe, ajusteEnUso, seccionDe, type Ajuste, type GrupoId, type Seccion } from './registro';
import { enUso } from '../negocio/perfil';

// Algo del propio salon: un servicio, una persona. Lo que busca quien escribe «precio del balayage».
export interface EntradaExtra {
  id: string;
  seccion: string;
  titulo: string;
  ayuda?: string;
  sinonimos?: string[];
}

export interface Resultado {
  tipo: 'ajuste' | 'seccion' | 'dato';
  id: string;
  seccion: string;
  grupo: GrupoId;
  titulo: string;
  ayuda?: string;
  pendiente?: boolean;
  puntos: number;
}

// Palabras que no ayudan a distinguir un ajuste de otro. «Cambiar» o «activar» parecen utiles,
// pero valen para todos los ajustes: dejarlas hace que pesen mas que lo que de verdad se busca.
const VACIAS = new Set([
  'a', 'al', 'algo', 'ante', 'aqui', 'como', 'con', 'cual', 'cuando', 'cuanto', 'de', 'del', 'desde', 'donde', 'e', 'el', 'en', 'es',
  'esta', 'este', 'esto', 'ha', 'han', 'hay', 'hacer', 'la', 'las', 'le', 'les', 'lo', 'los', 'me', 'mi', 'mis', 'muy', 'ni', 'no', 'nos',
  'o', 'para', 'pero', 'poder', 'poner', 'por', 'porque', 'puedo', 'puede', 'que', 'quiero', 'quisiera', 'necesito', 'se', 'ser', 'si',
  'sin', 'sobre', 'su', 'sus', 'tengo', 'tu', 'tus', 'un', 'una', 'unas', 'uno', 'unos', 'y', 'ya',
  'activar', 'ajustar', 'apagar', 'cambiar', 'configurar', 'desactivar', 'encender', 'modificar', 'quitar', 'ver',
]);

const SUFIJOS = [
  'aciones', 'acion', 'amientos', 'amiento', 'mente', 'iendo', 'ando', 'adas', 'idas', 'ados', 'idos',
  'ada', 'ida', 'ado', 'ido', 'ar', 'er', 'ir', 'es', 'os', 'as', 's', 'a', 'o', 'e',
];

export function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9%€ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// No es un lematizador de verdad, y no hace falta: basta con que las formas de una palabra caigan
// en la misma raiz. Si recorta de mas no pasa nada, porque se compara igual a los dos lados.
export function raiz(palabra: string): string {
  for (const sufijo of SUFIJOS) {
    if (palabra.endsWith(sufijo) && palabra.length - sufijo.length >= 3) return palabra.slice(0, -sufijo.length);
  }
  return palabra;
}

function distancia(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 1) return 2;
  let previa = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const fila = [i];
    for (let j = 1; j <= b.length; j++) {
      fila[j] = Math.min(previa[j] + 1, fila[j - 1] + 1, previa[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previa = fila;
  }
  return previa[b.length];
}

interface Campo { texto: string; raices: string[]; peso: number }

function campo(texto: string, peso: number): Campo {
  const limpio = normalizar(texto);
  return { texto: limpio, raices: limpio.split(' ').filter(Boolean).map(raiz), peso };
}

// 1 si casa exacta, menos cuanto mas floja es la coincidencia, 0 si no casa.
function afinidad(buscada: string, candidata: string): number {
  if (buscada === candidata) return 1;
  // El prefijo necesita cuatro letras: con tres, «pag» casaria con media lista.
  if (buscada.length >= 4 && candidata.startsWith(buscada)) return 0.8;
  // Por debajo de la errata: «recordatrio» es una errata de «recordatorio», no «recordar».
  if (candidata.length >= 4 && buscada.startsWith(candidata)) return 0.5;
  // Las erratas se perdonan solo en palabras largas: en las cortas, una letra es otra palabra.
  if (buscada.length >= 5 && candidata.length >= 5 && distancia(buscada, candidata) <= 1) return 0.6;
  return 0;
}

function puntuar(consulta: string, palabras: string[], campos: Campo[]): number {
  let suma = 0;
  let aciertos = 0;
  for (const palabra of palabras) {
    let mejor = 0;
    for (const c of campos) {
      for (const r of c.raices) {
        const a = afinidad(palabra, r) * c.peso;
        if (a > mejor) mejor = a;
      }
    }
    if (mejor > 0) { aciertos++; suma += mejor; }
  }
  if (aciertos === 0 || aciertos < Math.ceil(palabras.length / 2)) return 0;
  // Casar todas las palabras pesa mucho mas que casar una muy bien.
  const cobertura = aciertos / palabras.length;
  let total = suma * cobertura * cobertura;
  if (consulta.length >= 3) {
    for (const c of campos) {
      if (c.texto === consulta) total += c.peso * 3;
      else if (c.texto.includes(consulta)) total += c.peso * 1.5;
    }
  }
  return total;
}

interface Indexado { resultado: Omit<Resultado, 'puntos'>; campos: Campo[] }

const CON_PESOS = { titulo: 10, sinonimo: 7, ayuda: 2, contexto: 1 };

function indexarAjuste(a: Ajuste): Indexado {
  const seccion = seccionDe(a.seccion)!;
  return {
    resultado: {
      tipo: 'ajuste', id: a.id, seccion: a.seccion, grupo: seccion.grupo,
      titulo: a.etiqueta, ayuda: a.ayuda, pendiente: a.pendiente,
    },
    campos: [
      campo(a.etiqueta, CON_PESOS.titulo),
      ...(a.sinonimos ?? []).map((s) => campo(s, CON_PESOS.sinonimo)),
      ...(a.ayuda ? [campo(a.ayuda, CON_PESOS.ayuda)] : []),
      campo(seccion.titulo, CON_PESOS.contexto),
    ],
  };
}

function indexarSeccion(s: Seccion): Indexado {
  const grupo = GRUPOS.find((g) => g.id === s.grupo)!;
  return {
    resultado: { tipo: 'seccion', id: s.id, seccion: s.id, grupo: s.grupo, titulo: s.titulo },
    campos: [
      campo(s.titulo, CON_PESOS.titulo),
      ...(s.sinonimos ?? []).map((t) => campo(t, CON_PESOS.sinonimo)),
      campo(grupo.titulo, CON_PESOS.contexto),
      ...(grupo.sinonimos ?? []).map((t) => campo(t, CON_PESOS.contexto)),
    ],
  };
}

const INDICE: Indexado[] = [...SECCIONES.map(indexarSeccion), ...AJUSTES.map(indexarAjuste)];

export function palabrasDe(consulta: string): string[] {
  const todas = normalizar(consulta).split(' ').filter(Boolean);
  const utiles = todas.filter((p) => !VACIAS.has(p));
  // «activar» a secas no deja nada: mejor buscar eso que no contestar.
  return (utiles.length ? utiles : todas).map(raiz);
}

function indexarExtra(e: EntradaExtra): Indexado {
  const seccion = seccionDe(e.seccion)!;
  return {
    resultado: { tipo: 'dato', id: e.id, seccion: e.seccion, grupo: seccion.grupo, titulo: e.titulo, ayuda: e.ayuda },
    campos: [campo(e.titulo, CON_PESOS.titulo), ...(e.sinonimos ?? []).map((s) => campo(s, CON_PESOS.sinonimo))],
  };
}

export function buscarAjustes(consulta: string, limite = 8, extras: EntradaExtra[] = []): Resultado[] {
  const palabras = palabrasDe(consulta);
  if (palabras.length === 0) return [];
  const limpia = normalizar(consulta);
  const encontrados: Resultado[] = [];
  for (const entrada of [...INDICE, ...extras.map(indexarExtra)]) {
    // Lo que este negocio no usa no se ofrece: el indice es fijo, el perfil se mira al buscar.
    const r = entrada.resultado;
    if (r.tipo === 'ajuste' ? !ajusteEnUso(ajusteDe(r.id)) : !enUso(seccionDe(r.seccion))) continue;
    const puntos = puntuar(limpia, palabras, entrada.campos);
    if (puntos > 0) encontrados.push({ ...entrada.resultado, puntos });
  }
  return encontrados
    .sort((a, b) => b.puntos - a.puntos || (a.tipo === 'seccion' ? -1 : 1))
    .slice(0, limite);
}
