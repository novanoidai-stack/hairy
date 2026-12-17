// El perfil del negocio leido de la cuenta. Aparte de perfil.ts porque este si toca la red:
// perfil.ts no importa nada para poder usarse tambien en las edge functions.
import { supabase } from '@/lib/supabase';
import { reconciliarPerfil } from './perfil';

// Lee `negocio_config.config` y deja el perfil como diga. Si la lectura falla no toca nada:
// un fallo de red no puede convertir una barberia en peluqueria.
export async function reconciliarPerfilConCuenta(negocioId: string): Promise<'igual' | 'modulos' | 'voz'> {
  const { data, error } = await supabase
    .from('negocio_config')
    .select('config')
    .eq('negocio_id', negocioId)
    .maybeSingle();
  if (error) return 'igual';
  return reconciliarPerfil((data?.config ?? {}) as Record<string, unknown>);
}
