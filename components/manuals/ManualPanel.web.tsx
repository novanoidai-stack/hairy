// La ayuda de una pantalla, donde se necesita: una hoja con respuestas cortas que no saca
// de lo que se estaba haciendo. Antes era un manual con capturas que caducaban con cada
// cambio. Conserva su nombre y sus props porque la abren quince pantallas de otros frentes.
import { useEffect, useMemo } from 'react';
import { useRouter } from 'expo-router';
import { ListaRespuestas } from '@/components/ayuda/Respuestas.web';
import type { Respuesta } from '@/lib/ayuda/respuestas';
import type { ManualContent } from '@/lib/manuals/types';

interface Props {
  content: ManualContent;
  isMobile: boolean;
  onClose: () => void;
}

export function ManualPanel({ content, onClose }: Props) {
  const router = useRouter();
  const respuestas = useMemo<Respuesta[]>(() => content.secciones.map((s, i) => ({
    id: `${content.pageKey}-${i}`, pregunta: s.titulo, respuesta: s.texto, claves: '',
  })), [content]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  return (
    <>
      <div className="a-fondo" onClick={onClose} />
      <aside className="a-hoja" role="dialog" aria-modal="true" aria-label={`Ayuda de ${content.tituloPagina}`}>
        <div className="a-hoja-cabeza">
          <h2>{content.tituloPagina}</h2>
          <button type="button" className="a-cerrar" aria-label="Cerrar" onClick={onClose}>
            <svg width="14" height="14" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="m1.5 1.5 9 9m0-9-9 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </button>
        </div>
        <ListaRespuestas respuestas={respuestas} alNavegar={onClose} />
        <button type="button" className="a-accion" onClick={() => { onClose(); router.push('/(tabs)/ayuda' as never); }}>Buscar en la ayuda</button>
      </aside>
    </>
  );
}
