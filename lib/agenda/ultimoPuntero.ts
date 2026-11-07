// Donde se ha pulsado por ultima vez. El compositor se abre junto al hueco pulsado,
// y la agenda solo le dice la hora y el profesional: asi lo sabe sin que la rejilla
// tenga que pasarle coordenadas. Con el teclado no hay puntero reciente y se coloca
// arriba a la derecha.
import type { Punto } from './presentacionCita';

let ultimo: (Punto & { t: number }) | null = null;

if (typeof window !== 'undefined') {
  window.addEventListener(
    'pointerdown',
    (e) => {
      ultimo = { x: e.clientX, y: e.clientY, t: Date.now() };
    },
    true,
  );
}

export function punteroReciente(maxMs = 1500): Punto | null {
  if (!ultimo || Date.now() - ultimo.t > maxMs) return null;
  return { x: ultimo.x, y: ultimo.y };
}
