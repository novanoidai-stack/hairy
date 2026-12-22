// La pagina se queda abierta en el movil: al volver a ella, lo que ensena puede ser ya otra cosa.

import { useEffect } from 'react';

export const FRESCO_MS = 60000;

/** `visto`: de cuando es lo que se ve. Null: no hay nada que se quede viejo. */
export function useAlVolver(visto: number | null, hacer: () => void): void {
  useEffect(() => {
    if (visto === null) return;
    const mirar = () => {
      if (!document.hidden && Date.now() - visto > FRESCO_MS) hacer();
    };
    document.addEventListener('visibilitychange', mirar);
    // Un movil que se despierta tarda un momento en tener red, y la primera vez no llega.
    window.addEventListener('online', mirar);
    return () => {
      document.removeEventListener('visibilitychange', mirar);
      window.removeEventListener('online', mirar);
    };
  }, [visto]);
}
