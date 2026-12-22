// Abre la foto que ha elegido la persona y la deja lista para subir. Una foto de movil pesa entre 3 y
// 12 MB: por la red de un local, veinte son un cuarto de hora. Reducida son 200 KB.
import { CALIDAD, medidasReducidas } from './fotos';

/** Lanza si el navegador no sabe abrir la foto (un HEIC fuera de Safari, un archivo cortado). */
export async function prepararFoto(archivo: Blob): Promise<Blob> {
  const url = URL.createObjectURL(archivo);
  try {
    // Con <img>, el navegador ya aplica el giro que apunta la camara: una foto en vertical no sale tumbada.
    const img = new Image();
    img.src = url;
    await img.decode();
    const { ancho, alto } = medidasReducidas(img.naturalWidth, img.naturalHeight);
    const lienzo = document.createElement('canvas');
    lienzo.width = ancho;
    lienzo.height = alto;
    const c = lienzo.getContext('2d');
    if (!c || !ancho) throw new Error('foto_vacia');
    // Un JPEG no tiene transparencia: sin fondo, lo transparente saldria negro.
    c.fillStyle = '#fff';
    c.fillRect(0, 0, ancho, alto);
    c.imageSmoothingQuality = 'high';
    c.drawImage(img, 0, 0, ancho, alto);
    const foto = await new Promise<Blob | null>((ok) => { lienzo.toBlob(ok, 'image/jpeg', CALIDAD); });
    // El iPhone guarda pocos lienzos a la vez y no suelta los usados hasta que se vacian.
    lienzo.width = 0;
    lienzo.height = 0;
    if (!foto) throw new Error('foto_vacia');
    return foto;
  } finally {
    URL.revokeObjectURL(url);
  }
}
