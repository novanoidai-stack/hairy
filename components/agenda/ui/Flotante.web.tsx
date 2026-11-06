// Lo que flota sobre la agenda: un menu pegado a su boton y, en movil, una hoja que
// sube desde abajo. Una sola pieza para los dos, porque es lo mismo en dos tamanos.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useResponsive } from '@/lib/hooks/useResponsive';

interface Ancla {
  x: number;
  y: number;
}

export function Flotante({
  abierto,
  ancla,
  alinear = 'izquierda',
  ancho,
  onCerrar,
  children,
  etiqueta,
}: {
  abierto: boolean;
  /** Boton del que cuelga, o un punto de la pantalla (menu contextual). */
  ancla: HTMLElement | Ancla | null;
  alinear?: 'izquierda' | 'derecha';
  ancho?: number;
  onCerrar: () => void;
  children: ReactNode;
  etiqueta?: string;
}) {
  const { isMobile } = useResponsive();
  const caja = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    if (!abierto || isMobile || !caja.current) return;
    const r = caja.current.getBoundingClientRect();
    const margen = 8;
    let top: number;
    let left: number;
    if (ancla instanceof HTMLElement) {
      const a = ancla.getBoundingClientRect();
      top = a.bottom + 6;
      left = alinear === 'derecha' ? a.right - r.width : a.left;
    } else if (ancla) {
      top = ancla.y;
      left = ancla.x;
    } else {
      return;
    }
    // Nunca fuera de la pantalla: en las columnas de la derecha se abre hacia dentro.
    left = Math.max(margen, Math.min(left, window.innerWidth - r.width - margen));
    top = Math.max(margen, Math.min(top, window.innerHeight - r.height - margen));
    setPos({ top, left });
  }, [abierto, ancla, alinear, isMobile]);

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => {
      const t = e.target as Node;
      if (caja.current?.contains(t)) return;
      if (ancla instanceof HTMLElement && ancla.contains(t)) return;
      onCerrar();
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCerrar();
      }
    };
    document.addEventListener('mousedown', fuera);
    document.addEventListener('keydown', tecla, true);
    return () => {
      document.removeEventListener('mousedown', fuera);
      document.removeEventListener('keydown', tecla, true);
    };
  }, [abierto, ancla, onCerrar]);

  useEffect(() => {
    if (!abierto) setPos(null);
  }, [abierto]);

  if (!abierto || typeof document === 'undefined') return null;

  if (isMobile) {
    return createPortal(
      <>
        <div className="ag-velo-hoja" onClick={onCerrar} />
        <div ref={caja} className="ag-hoja" role="dialog" aria-label={etiqueta}>
          {children}
        </div>
      </>,
      document.body,
    );
  }

  return createPortal(
    <div
      ref={caja}
      className="ag-flotante"
      role="dialog"
      aria-label={etiqueta}
      style={{
        width: ancho,
        top: pos?.top ?? -9999,
        left: pos?.left ?? -9999,
      }}
    >
      {children}
    </div>,
    document.body,
  );
}
