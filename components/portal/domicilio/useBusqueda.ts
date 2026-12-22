// La busqueda por codigo postal. Va en la direccion (?cp=): se puede mandar, la portada manda aqui con
// ella, y al volver de la pagina de un barbero la lista sigue estando.

import { useEffect, useRef, useState } from 'react';
import { buscarBarberos } from '@/lib/portal/buscarDomicilio';
import { cpDeLaDireccion, type Barbero, type ErrorBusqueda } from '@/lib/portal/redDomicilio';
import { useAlVolver } from '../useAlVolver';

export type Busqueda =
  | { fase: 'nada' }
  | { fase: 'buscando'; cp: string }
  | { fase: 'lista'; cp: string; barberos: Barbero[]; visto: number }
  | { fase: 'error'; cp: string; que: ErrorBusqueda };

export function useBusqueda(slug: string) {
  const inicial = useRef(cpDeLaDireccion(window.location.search));
  const [busqueda, setBusqueda] = useState<Busqueda>(inicial.current ? { fase: 'buscando', cp: inicial.current } : { fase: 'nada' });
  const turno = useRef(0);

  // Solo se pinta la ultima busqueda. `callada`: la lista de antes se queda hasta tener la nueva, y si no
  // llega se queda del todo.
  async function buscar(cp: string, callada = false) {
    const mio = ++turno.current;
    if (!callada) setBusqueda({ fase: 'buscando', cp });
    let nueva: Busqueda;
    try {
      const r = await buscarBarberos(slug, cp);
      nueva = r.error !== undefined ? { fase: 'error', cp, que: r.error } : { fase: 'lista', cp, barberos: r.barberos, visto: Date.now() };
    } catch {
      nueva = { fase: 'error', cp, que: 'red' };
    }
    if (mio === turno.current && !(callada && nueva.fase === 'error')) setBusqueda(nueva);
  }

  useEffect(() => {
    if (inicial.current) void buscar(inicial.current);
  }, []);

  // «Puede hoy a las 17:00» deja de ser verdad en cuanto alguien reserva.
  useAlVolver(busqueda.fase === 'lista' ? busqueda.visto : null, () => {
    if (busqueda.fase === 'lista') void buscar(busqueda.cp, true);
  });

  return {
    busqueda,
    buscar(cp: string) {
      const url = new URL(window.location.href);
      url.searchParams.set('cp', cp);
      history.replaceState(null, '', url);
      void buscar(cp);
    },
  };
}
