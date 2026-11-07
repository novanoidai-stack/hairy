// Preparar un post de antes y despues para Instagram. Se abre solo si la clienta ha dado permiso
// para publicar sus fotos (Privacidad, en su ficha).
import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Boton, Hoja } from './kit.web';

export function InstagramPostModal({ fotos, onClose, tonoSalon }: { fotos: { id: string, created_at: string, url: string }[]; onClose: () => void; tonoSalon?: string }) {
  const [antes, setAntes] = useState<{ id: string, url: string } | null>(fotos.length === 2 ? fotos[1] : null); // Asumiendo que el más antiguo es el antes
  const [despues, setDespues] = useState<{ id: string, url: string } | null>(fotos.length === 2 ? fotos[0] : null);
  const [caption, setCaption] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [collageReady, setCollageReady] = useState(false);
  const [copiado, setCopiado] = useState(false);

  // Auto-seleccionar si solo hay 2
  useEffect(() => {
    if (fotos.length >= 2 && !antes && !despues) {
      const sorted = [...fotos].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
      setAntes(sorted[0]);
      setDespues(sorted[sorted.length - 1]);
    }
  }, [fotos]);

  useEffect(() => {
    if (antes && despues && canvasRef.current) {
      const drawCollage = async () => {
        const canvas = canvasRef.current!;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        // Limpiar
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        
        // Cargar imágenes
        const loadImg = (url: string) => new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.crossOrigin = 'anonymous'; // Necesario para CORS en Canvas
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = url;
        });

        try {
          const img1 = await loadImg(antes.url);
          const img2 = await loadImg(despues.url);

          // Dimensiones del canvas: 1080x1080 (cuadrado de Instagram)
          const size = 1080;
          canvas.width = size;
          canvas.height = size;

          // Dibujar Antes (mitad izquierda)
          // Cortar el centro de la imagen
          const drawHalf = (img: HTMLImageElement, isLeft: boolean) => {
            const hRatio = (size / 2) / img.width;
            const vRatio = size / img.height;
            const ratio = Math.max(hRatio, vRatio);
            const w = img.width * ratio;
            const h = img.height * ratio;
            const x = isLeft ? 0 : size / 2;
            const srcX = (img.width - (size / 2) / ratio) / 2;
            const srcY = (img.height - size / ratio) / 2;
            
            ctx.drawImage(
              img,
              srcX, srcY, (size / 2) / ratio, size / ratio, // Source
              x, 0, size / 2, size // Destination
            );
          };

          drawHalf(img1, true);
          drawHalf(img2, false);

          // Línea separadora
          ctx.beginPath();
          ctx.moveTo(size / 2, 0);
          ctx.lineTo(size / 2, size);
          ctx.lineWidth = 8;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();

          // Textos "Antes" y "Después"
          ctx.fillStyle = 'rgba(0,0,0,0.6)';
          ctx.fillRect(size / 4 - 80, size - 100, 160, 60);
          ctx.fillRect(size * 0.75 - 80, size - 100, 160, 60);
          
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 36px Arial';
          ctx.textAlign = 'center';
          ctx.fillText('ANTES', size / 4, size - 60);
          ctx.fillText('DESPUÉS', size * 0.75, size - 60);

          setCollageReady(true);
        } catch (e) {
          console.error("Error al generar collage:", e);
        }
      };
      drawCollage();
    } else {
      setCollageReady(false);
    }
  }, [antes, despues]);

  const generarPost = async () => {
    if (!antes || !despues) return;
    setLoading(true);
    setError('');
    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session?.session?.access_token;
      
      const res = await fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/chispa-vision-instagram`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          urlAntes: antes.url,
          urlDespues: despues.url,
          tonoSalon: tonoSalon || 'profesional'
        })
      });

      if (!res.ok) throw new Error('No se ha podido escribir el texto. Vuelve a intentarlo.');
      const data = await res.json();
      if (data.error) throw new Error(data.error);

      setCaption(data.caption);
    } catch (e) {
      setError((e as Error).message || 'No se ha podido escribir el texto.');
    } finally {
      setLoading(false);
    }
  };

  const descargarCollage = () => {
    if (!canvasRef.current) return;
    const url = canvasRef.current.toDataURL('image/jpeg', 0.9);
    const a = document.createElement('a');
    a.href = url;
    a.download = `antes-despues-${Date.now()}.jpg`;
    a.click();
  };

  const copiarCaption = async () => {
    try {
      await navigator.clipboard.writeText(caption);
      setCopiado(true);
    } catch {
      setError('Tu navegador no deja copiar. Selecciona el texto a mano.');
    }
  };

  const fila = (titulo: string, elegida: { id: string } | null, elegir: (f: { id: string; url: string }) => void) => (
    <div className="mc-campo">
      <span className="mc-etiqueta">{titulo}</span>
      <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
        {fotos.map((f) => (
          <button key={f.id} type="button" onClick={() => elegir(f)} aria-pressed={elegida?.id === f.id} style={{ flexShrink: 0, borderRadius: 10, padding: 2, boxShadow: elegida?.id === f.id ? '0 0 0 2px var(--m-acento)' : 'none' }}>
            <img src={f.url} alt="" style={{ display: 'block', width: 72, height: 72, objectFit: 'cover', borderRadius: 8 }} />
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <Hoja
      ancha
      titulo="Preparar un post"
      onCerrar={onClose}
      pie={(
        <>
          {collageReady ? <Boton className="mc-empuja" onClick={descargarCollage}>Descargar imagen</Boton> : null}
          <Boton tipo="primario" onClick={() => void generarPost()} disabled={!antes || !despues || loading}>{loading ? 'Escribiendo…' : 'Escribir el texto'}</Boton>
        </>
      )}
    >
      {fila('Antes', antes, setAntes)}
      {fila('Después', despues, setDespues)}
      <div style={{ marginTop: 16, width: '100%', maxWidth: 320, aspectRatio: '1 / 1', borderRadius: 12, overflow: 'hidden', background: 'var(--m-superficie)' }}>
        <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: antes && despues ? 'block' : 'none' }} />
      </div>
      {error ? <p className="mc-texto-error" style={{ marginTop: 12 }}>{error}</p> : null}
      {caption ? (
        <div style={{ marginTop: 16 }}>
          <div className="mc-burbuja-previa">{caption}</div>
          <button type="button" className="mc-enlace" style={{ marginTop: 8 }} onClick={() => void copiarCaption()}>{copiado ? 'Copiado' : 'Copiar el texto'}</button>
        </div>
      ) : null}
    </Hoja>
  );
}
