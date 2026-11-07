// Dias y horas con memoria corta. Todo lo que se pide al elegir un servicio se reaprovecha en los
// pasos siguientes: al llegar a «¿Cuándo?» las horas ya estan aqui y no hay pantalla de espera.
// La memoria dura poco porque la agenda cambia; quien manda al reservar es siempre el servidor.

import { getDiasDisponiblesCadena, getDisponibilidadCadena, type SlotDisponible } from '../reservaPublica';

const VIDA_DIAS_MS = 60000;
const VIDA_HORAS_MS = 30000;

const memoria = new Map<string, { hasta: number; valor: Promise<unknown> }>();

function recordar<T>(clave: string, vida: number, pedir: () => Promise<T>): Promise<T> {
  const previo = memoria.get(clave);
  if (previo && previo.hasta > Date.now()) return previo.valor as Promise<T>;
  const valor = pedir();
  memoria.set(clave, { hasta: Date.now() + vida, valor });
  valor.catch(() => memoria.delete(clave));
  return valor;
}

export function diasLibres(slug: string, ids: string[], prof: string | null): Promise<string[]> {
  return recordar(`d|${ids}|${prof}`, VIDA_DIAS_MS, () => getDiasDisponiblesCadena(slug, ids, prof));
}

export function horasLibres(slug: string, ids: string[], prof: string | null, dia: string): Promise<SlotDisponible[]> {
  return recordar(`h|${ids}|${prof}|${dia}`, VIDA_HORAS_MS, () => getDisponibilidadCadena(slug, ids, dia, prof));
}

// Tras un «hueco ocupado» lo guardado ya no es de fiar.
export function olvidarDisponibilidad(): void {
  memoria.clear();
}
