// Una jugada, de principio a fin: se apunta, se pide las veces que haga falta y se borra al saber que ha pasado.

import { useEffect, useRef, useState } from 'react';
import { crearTurno, guardarPendiente, leerPendiente, olvidarPendiente, type Pendiente, type PendienteDe, type TipoPendiente } from '@/lib/portal/club';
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
    if (r !== null) olvidarPendiente(club.slug, jugada);
    return r;
  } catch {
    // El servidor la ha rechazado entera (red.ts ya lo ha apuntado): no ha pasado nada y no hay que repetirla.
    olvidarPendiente(club.slug, jugada);
    return { error: 'fallo' } satisfies Negativa;
  }
}

/** Al llegar, al volver la red o al volver a la pagina: si queda una jugada de este tipo sin respuesta, se retoma. */
export function useRetomar<K extends TipoPendiente>(club: Club, tipo: K, retomar: (jugada: PendienteDe<K>) => unknown): void {
  useEffect(() => {
    const jugada = leerPendiente(club.slug, club.estado.codigo, [tipo]);
    if (jugada) retomar(jugada);
  }, [club.reanudar]);
}

/** El turno de esta pieza (crearTurno en lib/portal/club.ts). Al quitarla de la pantalla se suelta solo. */
export function useTurno(club: Club) {
  const ahora = useRef(club);
  ahora.current = club;
  const [turno] = useState(() => crearTurno({
    empezar: () => ahora.current.empezar(),
    acabar: () => ahora.current.acabar(),
    mirar: () => {
      ahora.current.refrescar().catch(() => undefined);
    },
  }));
  useEffect(() => () => turno.irse(), []);
  return turno;
}
