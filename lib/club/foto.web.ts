// La foto de una carta, lista para subir. En el movil de quien abre el sobre se ve a 300 px de ancho: la
// original de una camara pesa megas y tardaria mas en llegar que en darse la vuelta la carta.
import { reportarError } from '@/lib/reportarError';
import { supabase } from '@/lib/supabase';

const BUCKET = 'salon-fotos';
const LADO = 1000;

export async function reducirFoto(archivo: File): Promise<Blob> {
  const url = URL.createObjectURL(archivo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const escala = Math.min(1, LADO / Math.max(img.naturalWidth, img.naturalHeight));
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.round(img.naturalWidth * escala);
    lienzo.height = Math.round(img.naturalHeight * escala);
    const c = lienzo.getContext('2d');
    if (!c || !lienzo.width) throw new Error('foto_vacia');
    // Un JPEG no tiene transparencia: sin fondo, lo transparente saldria negro.
    c.fillStyle = 'white';
    c.fillRect(0, 0, lienzo.width, lienzo.height);
    c.drawImage(img, 0, 0, lienzo.width, lienzo.height);
    const foto = await new Promise<Blob | null>((ok) => { lienzo.toBlob(ok, 'image/jpeg', 0.85); });
    if (!foto) throw new Error('foto_vacia');
    return foto;
  } finally {
    URL.revokeObjectURL(url);
  }
}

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
