// A quien ofrecer un hueco: los proximos huecos para el servicio y la profesional de una clienta.
//
// La disponibilidad no se calcula aqui. Se le pregunta a disponibilidad_publica, la misma RPC que
// usa el portal, que ya tiene en cuenta horarios, bloqueos, reposos y recursos. Si el salon no tiene
// portal activo o el servicio no se reserva online, devuelve vacio y no se ofrece nada.
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

export function useSlugPortal(negocioId: string | null) {
  return useQuery({
    queryKey: ['negocio_portal', negocioId ?? '', 'slug'],
    enabled: !!negocioId,
    staleTime: 10 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.from('negocio_portal').select('slug, portal_activo').eq('negocio_id', negocioId as string).maybeSingle();
      if (error) throw error;
      return data?.portal_activo ? (data.slug as string) : null;
    },
  });
}

export interface Hueco { profesional_id: string; profesional_nombre: string; slot: string; en_reposo: boolean }

function fechaIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Busca dia a dia y para en cuanto hay huecos: casi siempre basta con hoy o manana. */
export async function buscarHuecos(slug: string, servicioId: string, profesionalId: string | null, dias = 4): Promise<Hueco[]> {
  const ahora = Date.now();
  for (let i = 0; i < dias; i++) {
    const dia = new Date(ahora + i * 86400000);
    const { data, error } = await supabase.rpc('disponibilidad_publica', {
      p_slug: slug, p_servicio_id: servicioId, p_fecha: fechaIso(dia), p_profesional_id: profesionalId,
    });
    if (error) throw error;
    const libres = ((data ?? []) as Hueco[]).filter((h) => new Date(h.slot).getTime() > ahora);
    if (libres.length > 0) return libres;
  }
  return [];
}

export function useHueco(slug: string | null | undefined, negocioId: string, servicioId: string | null, profesionalId: string | null) {
  return useQuery({
    // Empieza por `citas`: una cita nueva invalida los huecos que se estaban ofreciendo.
    queryKey: ['citas', negocioId, 'hueco', slug, servicioId, profesionalId],
    enabled: !!slug && !!servicioId,
    staleTime: 3 * 60 * 1000,
    queryFn: async () => (await buscarHuecos(slug as string, servicioId as string, profesionalId))[0] ?? null,
  });
}
