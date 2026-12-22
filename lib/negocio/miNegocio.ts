// La direccion publica del negocio de quien esta dentro, para todo lo que el programa ensena, copia,
// manda o imprime. Sale de mi_marca(), que es la unica que sabe si tiene direccion propia y como se
// llaman sus paginas: compuesta a mano en cada pantalla, el cartel dice una cosa y el WhatsApp otra.
//
//   const dir = useDireccion(negocioId, slug);
//   dir ? urlNegocio(dir, 'reservar') : null
import { useEffect, useSyncExternalStore } from 'react';
import { supabase } from '@/lib/supabase';
import { direccionDe, type Direccion, type MarcaNegocio } from './enlaces';
import { crearRecuerdo } from './recuerdo';

const recuerdo = crearRecuerdo({
  pedir: async () => {
    const { data, error } = await supabase.rpc('mi_marca');
    if (error) throw error;
    return (data as MarcaNegocio | null) ?? null;
  },
  caja: () => (typeof window === 'undefined' ? null : window.localStorage),
});

/** Quien acaba de cambiar la marca y ya la tiene delante (la tienda la devuelve al guardar) la deja aqui. */
export const fijarMiNegocio = recuerdo.fijar;
export const refrescarMiNegocio = recuerdo.refrescar;
/** Lo que se sabe ya, sin esperar a la red. */
export const miNegocioRecordado = (negocioId: string | null | undefined): MarcaNegocio | null => recuerdo.ficha(negocioId).marca;

/** Para quien no esta pintando: la que se recuerda y, si aun no hay ninguna, la pide. */
export async function leerMiNegocio(negocioId: string): Promise<MarcaNegocio | null> {
  const { marca } = recuerdo.ficha(negocioId);
  if (!marca) return (await recuerdo.refrescar(negocioId)) ?? null;
  recuerdo.refrescarSiToca(negocioId);
  return marca;
}

function useFicha(negocioId: string | null | undefined) {
  const leer = () => recuerdo.ficha(negocioId);
  const ficha = useSyncExternalStore(recuerdo.suscribir, leer, leer);
  useEffect(() => { if (negocioId) recuerdo.refrescarSiToca(negocioId); }, [negocioId]);
  return ficha;
}

export function useMiNegocio(negocioId: string | null | undefined): MarcaNegocio | null {
  return useFicha(negocioId).marca;
}

/**
 * De donde salen los enlaces. Null mientras no se sabe: mejor nada un instante que un enlace que cambia.
 * `slug`: el que la pantalla ya tiene leido; con la marca sin leer por un fallo de red, sale el de siempre.
 */
export function useDireccion(negocioId: string | null | undefined, slug?: string | null): Direccion | null {
  const ficha = useFicha(negocioId);
  return ficha.sabida ? direccionDe(ficha.marca, slug) : null;
}
