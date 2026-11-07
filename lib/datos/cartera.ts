// La cartera de clientas ya calculada, y lo que hace falta para pintarla.
//
// La RPC cartera_clientes() calcula todo en la BD y no depende del rol de quien mira. Mientras esa
// migracion no este aplicada se calcula aqui, paginando: PostgREST corta en 1.000 filas sin avisar,
// y eso es lo que dejaba cortas las cuentas de cualquier salon con historia.
import { useQuery } from '@tanstack/react-query';
import { IS_DEMO_MODE, supabase } from '@/lib/supabase';
import {
  agregarCartera, type FilaBonoBase, type FilaCartera, type FilaCitaBase, type FilaClienteBase, type FilaCobroBase,
} from '@/lib/clientes/cartera';
import { FRESCURA } from './queryClient';

const TAM_PAGINA = 1000;

type Respuesta<T> = { data: T[] | null; error: unknown };

/** Trae todas las filas de una consulta, de mil en mil. */
export async function todasLasFilas<T>(pedir: (desde: number, hasta: number) => PromiseLike<Respuesta<T>>): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; ; desde += TAM_PAGINA) {
    const { data, error } = await pedir(desde, desde + TAM_PAGINA - 1);
    if (error) throw error;
    const pagina = data ?? [];
    filas.push(...pagina);
    if (pagina.length < TAM_PAGINA) return filas;
  }
}

/** PostgREST dice PGRST202 cuando la funcion no existe: la migracion aun no se ha aplicado. */
export function faltaEnLaBD(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null;
  return e?.code === 'PGRST202' || e?.code === 'PGRST205' || e?.code === '42P01' || e?.code === '42883' || e?.code === 'PGRST204';
}

const COLS_CLIENTE =
  'id, nombre, telefono, email, fecha_nacimiento, alergias, etiquetas, bloqueado, frecuencia_dias, ' +
  'total_visitas, primera_visita, ultima_visita, ticket_medio, created_at';

async function agregarEnElNavegador(negocioId: string): Promise<FilaCartera[]> {
  const [clientes, citas, cobros, bonos] = await Promise.all([
    todasLasFilas<FilaClienteBase>((a, b) => supabase.from('clientes').select(COLS_CLIENTE).eq('negocio_id', negocioId).order('nombre').range(a, b) as never),
    todasLasFilas<FilaCitaBase>((a, b) => supabase.from('citas').select('id, cliente_id, inicio, estado, servicio_id, profesional_id, modificado_at, updated_at').eq('negocio_id', negocioId).order('inicio').range(a, b) as never),
    // RLS: el equipo solo ve sus propios cobros. Por eso el gasto de verdad lo da la RPC.
    todasLasFilas<FilaCobroBase>((a, b) => supabase.from('cobros').select('cliente_id, total_cents, propina_cents, estado').eq('negocio_id', negocioId).order('cobrado_at').range(a, b) as never),
    todasLasFilas<FilaBonoBase>((a, b) => supabase.from('bonos').select('cliente_id, sesiones_disponibles, estado').eq('negocio_id', negocioId).order('created_at').range(a, b) as never),
  ]);
  return agregarCartera(clientes, citas, cobros, bonos, new Date());
}

let rpcAusente = false;

export async function cargarCartera(negocioId: string): Promise<{ filas: FilaCartera[]; migrada: boolean }> {
  if (!rpcAusente) {
    const { data, error } = await supabase.rpc('cartera_clientes');
    if (!error) return { filas: (data ?? []) as FilaCartera[], migrada: true };
    if (!faltaEnLaBD(error)) throw error;
    rpcAusente = true;
  }
  return { filas: await agregarEnElNavegador(negocioId), migrada: false };
}

export function useCartera(negocioId: string | null) {
  return useQuery({
    queryKey: ['clientes', negocioId ?? '', 'cartera'],
    queryFn: () => cargarCartera(negocioId as string),
    enabled: !!negocioId,
    staleTime: FRESCURA.listado,
  });
}

/** En la demo la RLS bloquea sin error: el UPDATE devuelve cero filas. Se dice, no se finge. */
export const AVISO_DEMO = 'En la demo no se guardan los cambios.';

export async function guardarCliente(id: string, cambios: Record<string, unknown>): Promise<void> {
  const { data, error } = await supabase.from('clientes').update(cambios).eq('id', id).select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw new Error(IS_DEMO_MODE ? AVISO_DEMO : 'No se ha podido guardar. Recarga la página y vuelve a probar.');
}
