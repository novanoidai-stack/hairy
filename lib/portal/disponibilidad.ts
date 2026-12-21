// Dias y horas con memoria corta. Todo lo que se pide al elegir un servicio se reaprovecha en los
// pasos siguientes: al llegar a «¿Cuándo?» las horas ya estan aqui y no hay pantalla de espera.
// La memoria dura poco porque la agenda cambia; quien manda al reservar es siempre el servidor.
//
// A domicilio son otras horas (el trayecto ocupa la agenda y solo cuenta quien va), asi que el
// lugar va en la clave: una hora libre en el salon no dice nada de una a domicilio. Y el codigo postal
// tambien: cada zona tiene su trayecto.

import {
  getDiasDisponiblesCadena, getDiasDomicilio, getDisponibilidadCadena, getDisponibilidadDomicilio,
  type SlotDisponible,
} from '../reservaPublica';

export type Lugar = 'salon' | 'domicilio';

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

export function diasLibres(slug: string, ids: string[], prof: string | null, lugar: Lugar = 'salon', cp: string | null = null): Promise<string[]> {
  const donde = lugar === 'domicilio' ? `domicilio:${cp ?? ''}` : lugar;
  return recordar(`d|${donde}|${ids}|${prof}`, VIDA_DIAS_MS, () =>
    lugar === 'domicilio' ? getDiasDomicilio(slug, ids, prof, undefined, cp) : getDiasDisponiblesCadena(slug, ids, prof));
}

export function horasLibres(
  slug: string, ids: string[], prof: string | null, dia: string, lugar: Lugar = 'salon', cp: string | null = null,
): Promise<SlotDisponible[]> {
  const donde = lugar === 'domicilio' ? `domicilio:${cp ?? ''}` : lugar;
  return recordar(`h|${donde}|${ids}|${prof}|${dia}`, VIDA_HORAS_MS, () =>
    lugar === 'domicilio' ? getDisponibilidadDomicilio(slug, ids, dia, prof, cp) : getDisponibilidadCadena(slug, ids, dia, prof));
}

// Tras un «hueco ocupado» lo guardado ya no es de fiar.
export function olvidarDisponibilidad(): void {
  memoria.clear();
}
