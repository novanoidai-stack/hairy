// A que casas se va, en un solo paso desde la pagina de la red: enciende el modulo y la reserva por
// internet y guarda los codigos postales. Son las mismas claves que Ajustes -> A domicilio.
import { supabase } from '@/lib/supabase';
import { fusionarCambios } from '@/lib/ajustes/config';
import { reconciliarPerfil } from '@/lib/negocio/perfil';
import { leerEquipoDomicilio, tarifaDe } from '@/lib/portal/domicilio';

async function leer(negocioId: string): Promise<Record<string, unknown>> {
  const { data, error } = await supabase.from('negocio_config').select('config').eq('negocio_id', negocioId).maybeSingle();
  if (error) throw error;
  return (data?.config as Record<string, unknown> | null) ?? {};
}

/** Donde atiende. Solo se pregunta a quien esta solo: con equipo, cada persona tiene lo suyo en Ajustes. */
export type Sitio = 'domicilio' | 'ambos';

export interface DondeVoy {
  codigos: string[];
  tarifa: number;
  /** La unica ficha activa, o null si hay equipo. */
  ficha: string | null;
  sitio: Sitio;
}

export async function leerDondeVoy(negocioId: string): Promise<DondeVoy> {
  const [c, fichas, portal] = await Promise.all([
    leer(negocioId),
    supabase.from('profesionales').select('id').eq('negocio_id', negocioId).eq('activo', true).limit(2),
    supabase.from('negocio_portal').select('direccion').eq('negocio_id', negocioId).maybeSingle(),
  ]);
  if (fichas.error) throw fichas.error;
  if (portal.error) throw portal.error;
  const ficha = fichas.data?.length === 1 ? String(fichas.data[0].id) : null;
  const yaVa = (c.modulos as Record<string, unknown> | undefined)?.domicilio === true;
  const dicho = ficha ? leerEquipoDomicilio(c.domicilioEquipo)[ficha] : undefined;
  // Sin haberlo dicho nunca, lo que hace pensar que tiene local es que haya puesto su direccion.
  const conLocal = yaVa ? dicho !== 'domicilio' : Boolean(String(portal.data?.direccion ?? '').trim());
  return {
    codigos: Array.isArray(c.domicilioCodigosPostales) ? c.domicilioCodigosPostales.map(String) : [],
    tarifa: tarifaDe(c.domicilioTarifa), ficha, sitio: conLocal ? 'ambos' : 'domicilio',
  };
}

export async function guardarDondeVoy(negocioId: string, { codigos, tarifa, ficha, sitio }: DondeVoy): Promise<void> {
  // Se relee justo antes: lo que se haya cambiado en Ajustes mientras tanto no se pisa.
  const actual = await leer(negocioId);
  const modulos = actual.modulos && typeof actual.modulos === 'object' && !Array.isArray(actual.modulos) ? actual.modulos : {};
  const equipo = leerEquipoDomicilio(actual.domicilioEquipo);
  if (ficha) {
    delete equipo[ficha];
    if (sitio === 'domicilio') equipo[ficha] = 'domicilio';
  }
  const config = fusionarCambios(actual, {
    modulos: { ...modulos, domicilio: true }, domicilioEnPortal: true, domicilioCodigosPostales: codigos, domicilioTarifa: tarifa,
    domicilioEquipo: equipo,
  });
  const { error } = await supabase.from('negocio_config').upsert(
    { negocio_id: negocioId, config, updated_at: new Date().toISOString() }, { onConflict: 'negocio_id' },
  );
  if (error) throw error;
  reconciliarPerfil(config);
}

/** Enciende las reservas por internet. Devuelve false si todavia no hay pagina que encender. */
export async function encenderReservas(negocioId: string): Promise<boolean> {
  const { data, error } = await supabase.from('negocio_portal')
    .update({ portal_activo: true, updated_at: new Date().toISOString() })
    .eq('negocio_id', negocioId).select('slug');
  if (error) throw error;
  return (data ?? []).length > 0;
}
