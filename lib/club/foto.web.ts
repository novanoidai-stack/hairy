// Donde vive la foto de una carta. De dejarla lista para subir se encarga lib/tienda/prepararFoto.web.ts.
import { reportarError } from '@/lib/reportarError';
import { supabase } from '@/lib/supabase';
import { BUCKET } from '@/lib/tienda/fotos';

export async function subirFoto(negocioId: string, foto: Blob): Promise<string> {
  const ruta = `${negocioId}/club/carta-${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(ruta, foto, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  return supabase.storage.from(BUCKET).getPublicUrl(ruta).data.publicUrl;
}

/** Solo borra lo que se subio desde aqui: una foto puede ser de otra carpeta y usarse en mas sitios. */
export async function borrarFoto(negocioId: string, url: string | null): Promise<void> {
  const marca = `/${BUCKET}/`;
  const i = (url ?? '').indexOf(marca);
  const ruta = i < 0 ? '' : (url as string).slice(i + marca.length).split('?')[0];
  if (!ruta.startsWith(`${negocioId}/club/`)) return;
  const { error } = await supabase.storage.from(BUCKET).remove([ruta]);
  if (error) reportarError(error, { origen: 'app', tipo: 'operativo' });
}
