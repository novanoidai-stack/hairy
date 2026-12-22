// Lo de la tienda que necesita Stock: quien ha apartado que, y que esta en la web. Se pide aparte de los
// productos: si esto falla, el stock se sigue viendo y moviendo.
import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { useFocusEffect } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useAvisos } from '@/lib/hooks/useAvisos';
import { cargarEnLaWeb, cargarTienda, fraseDeFallo, FUERA_DE_LA_WEB, type EnLaWeb, type PanelTienda } from './datos';
import type { Apartado } from './apartados';
import { conTope } from './respuesta';

const NINGUNO: Apartado[] = [];

export interface Tienda {
  /** Null mientras no se sabe, o si el negocio no puede tener tienda. */
  panel: PanelTienda | null;
  web: ReadonlyMap<string, EnLaWeb>;
  error: string;
  recargar: () => Promise<PanelTienda | null>;
  ponerPanel: Dispatch<SetStateAction<PanelTienda | null>>;
  /** Lo que se acaba de guardar, sin esperar a volver a leerlo. */
  cambiarWeb: (ids: string[], cambio: Partial<EnLaWeb>) => void;
}

const NADA: ReadonlyMap<string, EnLaWeb> = new Map();

export function useTienda(negocioId: string | null | undefined): Tienda {
  const [panel, setPanel] = useState<PanelTienda | null>(null);
  const [web, setWeb] = useState<ReadonlyMap<string, EnLaWeb>>(NADA);
  const [error, setError] = useState('');
  const turno = useRef(0);
  const { apartados } = useAvisos();

  const recargar = useCallback(async () => {
    if (!negocioId) return null;
    const mio = ++turno.current;
    const lectura = Promise.all([cargarTienda(negocioId), cargarEnLaWeb(negocioId)]).then(([p, w]) => {
      // Una lectura lenta no puede pisar a otra posterior.
      if (mio === turno.current) { setPanel(p); setWeb(w); setError(''); }
      return p;
    });
    // Stock no espera sin fin a la tienda: a los diez segundos se ve sin ella. Si contesta mas tarde, tambien vale.
    try { return await conTope(lectura); } catch (e) {
      if (mio === turno.current) setError(fraseDeFallo(e, 'No se ha podido cargar la tienda.'));
      return null;
    }
  }, [negocioId]);

  // Al volver a la pestana tambien: sigue montada, y mientras tanto alguien lo ha recogido en otra caja.
  useFocusEffect(useCallback(() => { void recargar(); }, [recargar]));

  // La campana ya pregunta cada poco por los apartados vivos: si no son los que hay aqui, se relee. Uno que
  // se ha recogido en otra caja no puede seguir esperando en esta.
  const aqui = useRef<PanelTienda['apartados']>([]);
  aqui.current = panel?.apartados ?? [];
  useEffect(() => {
    const vivos = new Set(apartados.map((a) => a.id));
    const conocidos = new Set(aqui.current.map((a) => a.id));
    const sobra = aqui.current.some((a) => !vivos.has(a.id) && Date.parse(a.hasta) > Date.now());
    if (sobra || apartados.some((a) => !conocidos.has(a.id))) void recargar();
  }, [apartados, recargar]);

  const cambiarWeb = useCallback((ids: string[], cambio: Partial<EnLaWeb>) => {
    setWeb((w) => {
      const nuevo = new Map(w);
      for (const id of ids) nuevo.set(id, { ...(w.get(id) ?? FUERA_DE_LA_WEB), ...cambio });
      return nuevo;
    });
  }, []);

  return { panel, web, error, recargar, ponerPanel: setPanel, cambiarWeb };
}

/** Lo que hay apartado, para quien vende en el local. Sin `vende` no se pide nada: casi ningun cobro lleva algo de la tienda. */
export function useApartadosAlVender(negocioId: string | null | undefined, vende: boolean): Apartado[] {
  const { data } = useQuery({
    queryKey: ['tienda', 'apartados', negocioId],
    queryFn: async () => (await cargarTienda(negocioId as string)).apartados,
    enabled: !!negocioId && vende,
    staleTime: 20_000,
    retry: false,
  });
  return data ?? NINGUNO;
}
