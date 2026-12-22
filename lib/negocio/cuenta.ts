// El perfil del negocio leido de la cuenta. Aparte de perfil.ts porque este si toca la red:
// perfil.ts no importa nada para poder usarse tambien en las edge functions.
import { supabase } from '@/lib/supabase';
import { reconciliarPerfil } from './perfil';
import { fijarMarca, marcaDesde } from './marca';
import { refrescarMiNegocio } from './miNegocio';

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

// La marca del salon en el programa. Apagada (lo normal) no cuesta ninguna consulta. Con un
// fallo de lectura no se toca: la red no le quita a nadie su color.
export async function reconciliarMarcaConCuenta(config: Record<string, unknown>, negocioId: string): Promise<void> {
  if (config.marcaEnPrograma !== true) { fijarMarca(null); return; }
  // La misma lectura que usan los enlaces: no se pide dos veces.
  const m = await refrescarMiNegocio(negocioId);
  if (m === undefined) return;
  fijarMarca(marcaDesde(config, m && { color_acento: m.color, logo_url: m.logo, nombre_publico: m.nombre, slug: m.slug, icono_url: m.icono, tema: m.tema }));
}
