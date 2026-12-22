// Una jugada, de principio a fin: se apunta, se pide las veces que haga falta y se borra al saber que ha pasado.

import { useEffect, useRef } from 'react';
import { guardarPendiente, leerPendiente, olvidarPendiente, type Pendiente } from '@/lib/portal/club';
import type { Club } from './contexto';
import { insistir, type Negativa, type Respuesta } from './llamadas';

/**
 * Null: no hay respuesta. La jugada sigue apuntada con su clave, y al volver la red o la pagina se repite sin
 * que cuente dos veces.
 */
export async function pedirJugada<T>(club: Club, jugada: Pendiente, pedir: () => Promise<Respuesta<T>>, alFallar: () => void): Promise<Respuesta<T> | null> {
  guardarPendiente(club.slug, club.estado.codigo, jugada);
  try {
    const r = await insistir(pedir, alFallar);
    if (r !== null) olvidarPendiente(club.slug);
    return r;
  } catch {
    // El servidor la ha rechazado entera (red.ts ya lo ha apuntado): no ha pasado nada y no hay que repetirla.
    olvidarPendiente(club.slug);
    return { error: 'fallo' } satisfies Negativa;
  }
}

type DeTipo<K extends Pendiente['tipo']> = Extract<Pendiente, { tipo: K }>;

/** Al llegar, al volver la red o al volver a la pagina: si queda una jugada de este tipo sin respuesta, se retoma. */
export function useRetomar<K extends Pendiente['tipo']>(club: Club, tipo: K, retomar: (jugada: DeTipo<K>) => unknown): void {
  useEffect(() => {
    const jugada = leerPendiente(club.slug, club.estado.codigo);
    if (jugada?.tipo === tipo) retomar(jugada as DeTipo<K>);
  }, [club.reanudar]);
}

/**
 * El turno de una jugada que se ensena poco a poco: entre que contesta el servidor y que se acaba de ver pasan
 * segundos. Si la pieza se quita antes (el gesto de volver atras del movil), el turno se suelta y se mira como ha
 * quedado todo: sin esto, el club entero se quedaria esperando.
 */
export function useTurno(club: Club) {
  const mio = useRef(false);
  const vivo = useRef(true);
  const mirar = () => {
    club.refrescar().catch(() => undefined);
  };
  const soltar = () => {
    if (!mio.current) return;
    mio.current = false;
    club.acabar();
  };
  useEffect(() => () => {
    vivo.current = false;
    if (!mio.current) return;
    soltar();
    mirar();
  }, []);
  return {
    tomar: () => (mio.current = club.empezar()),
    soltar,
    /** Al llegar la respuesta: false si ya no hay nadie mirando. */
    sigue: () => {
      if (!vivo.current) mirar();
      return vivo.current;
    },
  };
}
