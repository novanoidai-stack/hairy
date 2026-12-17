// Registro de cuando el salon le ha escrito o llamado a una clienta.
//
// Sin esto la cola de "a quien llamar" no bajaba nunca y nadie sabia si ya se habia hablado con
// ella. Vive en cliente_contactos. Mientras esa migracion no se aplique, y en la demo, que no
// escribe, se guarda en el navegador para que la cola se comporte igual.
import { useQuery } from '@tanstack/react-query';
import { IS_DEMO_MODE, supabase } from '@/lib/supabase';
import { reportarError } from '@/lib/reportarError';
import type { ContactoReciente, MotivoRecordatorio } from '@/lib/clientes/recordatorios';
import { faltaEnLaBD } from './cartera';

export type CanalContacto = 'whatsapp' | 'llamada' | 'email' | 'en_persona' | 'ninguno';

export interface Contacto extends ContactoReciente {
  id: string;
  motivo: MotivoRecordatorio | 'hueco' | 'campana' | 'otro';
  canal: CanalContacto;
  nota: string | null;
}

const claveLocal = (negocioId: string) => `mecha-contactos-${negocioId}`;

function leerLocales(negocioId: string): Contacto[] {
  try { return JSON.parse(localStorage.getItem(claveLocal(negocioId)) ?? '[]') as Contacto[]; } catch { return []; }
}

function escribirLocales(negocioId: string, lista: Contacto[]) {
  try { localStorage.setItem(claveLocal(negocioId), JSON.stringify(lista.slice(-500))); } catch { /* sin almacenamiento: la cola no recuerda */ }
}

let tablaAusente = false;

export async function cargarContactos(negocioId: string): Promise<Contacto[]> {
  const locales = leerLocales(negocioId);
  if (tablaAusente || IS_DEMO_MODE) return locales;
  const desde = new Date(Date.now() - 120 * 86400000).toISOString();
  const { data, error } = await supabase.from('cliente_contactos')
    .select('id, cliente_id, motivo, canal, nota, posponer_hasta, created_at')
    .eq('negocio_id', negocioId).gte('created_at', desde).order('created_at', { ascending: false }).limit(2000);
  if (error) {
    if (faltaEnLaBD(error)) { tablaAusente = true; return locales; }
    throw error;
  }
  return [...(data ?? []) as Contacto[], ...locales];
}

export function useContactos(negocioId: string | null) {
  return useQuery({
    queryKey: ['cliente_contactos', negocioId ?? ''],
    queryFn: () => cargarContactos(negocioId as string),
    enabled: !!negocioId,
  });
}

export async function registrarContacto(negocioId: string, c: {
  clienteId: string; motivo: Contacto['motivo']; canal: CanalContacto; nota?: string | null; posponerHasta?: string | null;
}): Promise<Contacto> {
  const fila = {
    negocio_id: negocioId, cliente_id: c.clienteId, motivo: c.motivo, canal: c.canal,
    nota: c.nota ?? null, posponer_hasta: c.posponerHasta ?? null,
  };
  if (!tablaAusente && !IS_DEMO_MODE) {
    const { data, error } = await supabase.from('cliente_contactos').insert(fila)
      .select('id, cliente_id, motivo, canal, nota, posponer_hasta, created_at').single();
    if (!error) return data as Contacto;
    if (!faltaEnLaBD(error)) {
      reportarError(error, { origen: 'app', tipo: 'operativo' });
      throw error;
    }
    tablaAusente = true;
  }
  const local: Contacto = {
    id: `local-${Date.now()}`, cliente_id: c.clienteId, motivo: c.motivo, canal: c.canal, nota: c.nota ?? null,
    posponer_hasta: c.posponerHasta ?? null, created_at: new Date().toISOString(),
  };
  escribirLocales(negocioId, [...leerLocales(negocioId), local]);
  return local;
}

export async function borrarContacto(negocioId: string, id: string): Promise<void> {
  if (id.startsWith('local-')) {
    escribirLocales(negocioId, leerLocales(negocioId).filter((c) => c.id !== id));
    return;
  }
  const { error } = await supabase.from('cliente_contactos').delete().eq('id', id);
  if (error) throw error;
}
