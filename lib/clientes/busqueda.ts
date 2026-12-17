// Buscar en la cartera.
//
// En el mostrador se busca de memoria: "marta gar", "600 66", "lucia" sin tilde, el correo o una
// etiqueta. Cada palabra tiene que aparecer en algun sitio de la ficha, sin importar el orden.
// Modulo puro: `deno test lib/clientes/`.
import { normalizarTelefono, telefonoCoincide } from './telefono.ts';

/** Minusculas y sin tildes: se busca como se escribe en un teclado con prisa. */
export function normalizarTexto(s: string | null | undefined): string {
  return (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

export interface CamposBusqueda {
  nombre: string | null;
  telefono?: string | null;
  email?: string | null;
  etiquetas?: string[] | null;
}

/** Lo normalizado se guarda una vez por clienta: la lista se filtra a cada tecla. */
export interface IndiceBusqueda {
  nombre: string;
  telefono: string | null;
  resto: string;
}

export function indexar(c: CamposBusqueda): IndiceBusqueda {
  return {
    nombre: normalizarTexto(c.nombre),
    telefono: c.telefono ?? null,
    resto: normalizarTexto([c.email ?? '', ...(c.etiquetas ?? [])].join(' ')),
  };
}

// Solo cifras y separadores de telefono: "600 666 777" es UN numero, no tres palabras.
const ES_TELEFONO = /^[\d\s+().-]+$/;

export interface Consulta {
  texto: string;
  telefono: string | null;
  palabras: string[];
}

export function prepararConsulta(q: string): Consulta {
  const texto = normalizarTexto(q);
  if (!texto) return { texto: '', telefono: null, palabras: [] };
  if (ES_TELEFONO.test(texto)) return { texto, telefono: texto, palabras: [] };
  return { texto, telefono: null, palabras: texto.split(/\s+/) };
}

/** Menos es mejor. null = no coincide. */
export function puntuar(i: IndiceBusqueda, c: Consulta): number | null {
  if (!c.texto) return 0;
  if (c.telefono !== null) return telefonoCoincide(i.telefono, c.telefono) ? 2 : null;

  let puntos = 2;
  for (const palabra of c.palabras) {
    const enNombre = i.nombre.includes(palabra);
    const enResto = i.resto.includes(palabra);
    const enTelefono = normalizarTelefono(palabra).length >= 3 && telefonoCoincide(i.telefono, palabra);
    if (!enNombre && !enResto && !enTelefono) return null;
    if (enNombre && (i.nombre.startsWith(palabra) || i.nombre.includes(` ${palabra}`))) puntos = Math.min(puntos, 1);
  }
  return i.nombre.startsWith(c.texto) ? 0 : puntos;
}

/** Filtra y deja primero a quien empieza por lo escrito. Respeta el orden dado en los empates. */
export function buscar<T>(lista: T[], q: string, indice: (t: T) => IndiceBusqueda): T[] {
  const consulta = prepararConsulta(q);
  if (!consulta.texto) return lista;
  const con: { t: T; p: number; n: number }[] = [];
  lista.forEach((t, n) => {
    const p = puntuar(indice(t), consulta);
    if (p !== null) con.push({ t, p, n });
  });
  return con.sort((a, b) => a.p - b.p || a.n - b.n).map((x) => x.t);
}
