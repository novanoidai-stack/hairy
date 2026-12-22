// Los ajustes de la tienda y como se guardan. No viven en negocio_config: abrirla pide plan y portal encendido, y eso lo
// comprueba tienda_guardar(). Por lo demas se guardan como el resto de Ajustes, solos y sin boton.
//
// Lo lleva AjustesProvider y no su seccion: de ella se puede salir con un guardado en el aire, y si falla hay que decirlo
// igual y poder reintentarlo.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IS_DEMO_MODE } from '@/lib/supabase';
import { cargarTienda, fraseDeFallo, guardarTienda, type AjustesTienda, type PanelTienda } from './datos';
import { conTope, ErrorTienda } from './respuesta';

const ESPERA_TEXTO_MS = 600;
// Un no del servidor se lee y se va. Lo de la red se queda hasta que se arregla.
const SE_LEE_MS = 6000;

export interface AjustesDeTienda {
  panel: PanelTienda | null;
  /** Lo que hay en pantalla. Mientras se escribe va por delante de lo guardado. */
  valores: AjustesTienda | null;
  /** Por que no se ha podido cargar. */
  error: string;
  cargar: () => Promise<void>;
  cambiar: (cambios: Partial<AjustesTienda>, espera?: number) => void;
  /** Lo escrito ya no vale: no se manda, y se queda lo guardado. */
  deshacer: (clave: keyof AjustesTienda) => void;
}

export interface FalloAlGuardar { texto: string; reintentar?: () => Promise<void> }

export function useAjustesTienda(negocioId: string, avisar: (texto: string) => void): { tienda: AjustesDeTienda; fallo: FalloAlGuardar | null } {
  const [panel, setPanel] = useState<PanelTienda | null>(null);
  const [valores, setValores] = useState<AjustesTienda | null>(null);
  const [error, setError] = useState('');
  const [fallo, setFallo] = useState<{ texto: string; deRed: boolean } | null>(null);
  const guardado = useRef<AjustesTienda | null>(null);
  const pendiente = useRef<Partial<AjustesTienda>>({});
  const reloj = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const enVuelo = useRef<Promise<void> | null>(null);
  const turno = useRef(0);

  // De una en una, y lo que se toca mientras tanto sale en la siguiente.
  const enviar = useCallback((): Promise<void> => {
    clearTimeout(reloj.current);
    enVuelo.current ??= (async () => {
      while (Object.keys(pendiente.current).length > 0) {
        const cambios = pendiente.current;
        pendiente.current = {};
        try {
          const p = await guardarTienda(negocioId, cambios);
          guardado.current = p.ajustes;
          setPanel(p);
          // Un no se queda a la vista su tiempo; lo de la red ya se ha arreglado.
          setFallo((f) => (f?.deRed ? null : f));
          avisar('Guardado');
        } catch (e) {
          const deRed = !(e instanceof ErrorTienda);
          setFallo({ texto: fraseDeFallo(e, 'No se ha podido guardar.'), deRed });
          if (deRed) {
            pendiente.current = { ...cambios, ...pendiente.current };
            return;
          }
          // El servidor ha dicho que no: vuelve a estar lo que hay, salvo lo que se haya tocado despues.
          if (guardado.current) setValores({ ...guardado.current, ...pendiente.current });
        }
      }
    })().finally(() => { enVuelo.current = null; });
    return enVuelo.current;
  }, [negocioId, avisar]);

  const cargar = useCallback(async () => {
    const mio = ++turno.current;
    setError('');
    // Lo que no llego a guardarse, antes que nada: si no, se leeria lo de antes.
    await enviar();
    try {
      const p = await conTope(cargarTienda(negocioId));
      // Una lectura lenta no puede pisar a otra posterior, ni a lo que se haya tocado mientras.
      if (mio !== turno.current) return;
      guardado.current = p.ajustes;
      setPanel(p);
      setValores({ ...p.ajustes, ...pendiente.current });
    } catch (e) {
      if (mio === turno.current) setError(fraseDeFallo(e, 'No se ha podido cargar tu tienda.'));
    }
  }, [negocioId, enviar]);

  const cambiar = useCallback((cambios: Partial<AjustesTienda>, espera = ESPERA_TEXTO_MS) => {
    setValores((v) => (v ? { ...v, ...cambios } : v));
    setFallo(null);
    if (IS_DEMO_MODE) { avisar('En la demo no se guarda'); return; }
    turno.current += 1;
    pendiente.current = { ...pendiente.current, ...cambios };
    clearTimeout(reloj.current);
    reloj.current = setTimeout(() => { void enviar(); }, espera);
  }, [avisar, enviar]);

  const deshacer = useCallback((clave: keyof AjustesTienda) => {
    delete pendiente.current[clave];
    setValores((v) => (v && guardado.current ? { ...v, [clave]: guardado.current[clave] } : v));
  }, []);

  // Al salir de Ajustes o cerrar la pestana no se pierde lo que estaba esperando; al volver la red, tampoco lo que fallo.
  useEffect(() => {
    const vaciar = () => { void enviar(); };
    window.addEventListener('pagehide', vaciar);
    window.addEventListener('online', vaciar);
    return () => {
      window.removeEventListener('pagehide', vaciar);
      window.removeEventListener('online', vaciar);
      vaciar();
    };
  }, [enviar]);

  useEffect(() => {
    if (!fallo || fallo.deRed) return undefined;
    const t = setTimeout(() => setFallo(null), SE_LEE_MS);
    return () => clearTimeout(t);
  }, [fallo]);

  const tienda = useMemo(() => ({ panel, valores, error, cargar, cambiar, deshacer }), [panel, valores, error, cargar, cambiar, deshacer]);
  return { tienda, fallo: fallo && { texto: fallo.texto, reintentar: fallo.deRed ? enviar : undefined } };
}
