// Dialogo de la agenda. Solo para lo que pide una decision: lo demas es un inspector
// o una hoja. Esc cierra.
import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export function Dialogo({
  titulo,
  children,
  onCerrar,
  ancho,
}: {
  titulo: string;
  children: ReactNode;
  onCerrar?: () => void;
  ancho?: number;
}) {
  useEffect(() => {
    if (!onCerrar) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCerrar();
    };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [onCerrar]);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="ag-velo" onClick={onCerrar}>
      <div
        className="ag-dialogo"
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        style={ancho ? { maxWidth: ancho } : undefined}
        onClick={(e) => e.stopPropagation()}
      >
        <h3>{titulo}</h3>
        {children}
      </div>
    </div>,
    document.body,
  );
}
