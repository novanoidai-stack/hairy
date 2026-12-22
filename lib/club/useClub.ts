// El club, leido de la base de datos. Todo cuelga de la misma clave: despues de cobrar, dar un vale o cambiar
// un ajuste, `olvidarClub` hace que se vuelva a pedir lo que este en pantalla.
//
// Un negocio sin club contesta null. Si la consulta falla se queda en undefined, y entonces no se ensena
// nada: es lo mismo que veria quien no lo tiene.
import { useQuery, type QueryClient } from '@tanstack/react-query';
import { FRESCURA } from '@/lib/datos/queryClient';
import { mensajeDeError } from '@/lib/errores';
import { usePerfil } from '@/lib/hooks/usePerfil';
import type { MarcaNegocio } from '@/lib/negocio/enlaces';
import { supabase } from '@/lib/supabase';
import { apuntarClub, clubEncendido } from './encendido';
import type { PanelClub, SocioClub } from './tipos';

const RAIZ = 'club_ajustes';

export const claveClub = (negocioId: string, ...que: string[]) => [RAIZ, negocioId, ...que] as const;
export const olvidarClub = (qc: QueryClient) => qc.invalidateQueries({ queryKey: [RAIZ] });

/** Llama a una funcion que solo lee y devuelve lo que contesta, o falla. */
export async function pedir<T>(funcion: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(funcion, args);
  if (error) throw error;
  return data as T;
}

/** Lo que hay que ensenar tal cual a quien lo ha intentado. */
export class FalloClub extends Error {
  /** Sin respuesta del servidor: puede que si se haya hecho. */
  sinRespuesta = false;
}

/** Llama a una funcion que cambia algo. Si no ha podido ser, falla con la frase que dice por que. */
export async function cambiar<T = PanelClub>(funcion: string, args: Record<string, unknown>, frase: (codigo: string) => string): Promise<T> {
  const { data, error } = await supabase.rpc(funcion, args);
  if (error) {
    const fallo = new FalloClub(mensajeDeError(error, 'No se ha podido guardar. Prueba otra vez.'));
    fallo.sinRespuesta = !error.code;
    throw fallo;
  }
  const codigo = (data as { error?: string } | null)?.error;
  if (codigo) throw new FalloClub(frase(codigo));
  return data as T;
}

export const consultaPanel = (negocioId: string) => ({
  queryKey: claveClub(negocioId, 'panel'),
  queryFn: async () => {
    const panel = await pedir<PanelClub | null>('club_panel');
    apuntarClub(panel !== null);
    return panel;
  },
  enabled: !!negocioId,
  staleTime: FRESCURA.referencia,
});

export const consultaSocio = (negocioId: string, clienteId: string) => ({
  queryKey: claveClub(negocioId, 'socio', clienteId),
  queryFn: () => pedir<SocioClub | null>('club_de_cliente', { p_cliente_id: clienteId }),
});

export function useClub(): PanelClub | null | undefined {
  const perfil = usePerfil();
  return useQuery(consultaPanel(perfil?.negocio_id ?? '')).data;
}

/** Solo si lo tiene. Mientras llega la respuesta vale la ultima que hubo: nada aparece un instante y se va. */
export function useTieneClub(): boolean {
  const club = useClub();
  return club === undefined ? clubEncendido() : club !== null;
}

/** El nombre, la direccion y el color de sus paginas publicas. Null si no tiene portal. */
export const consultaMarca = (negocioId: string) => ({
  queryKey: ['negocio_portal', negocioId, 'marca'] as const,
  queryFn: () => pedir<MarcaNegocio | null>('mi_marca'),
  enabled: !!negocioId,
  staleTime: FRESCURA.referencia,
});
