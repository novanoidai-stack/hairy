// El coach ya no existe: resaltaba los botones de la barra y explicaba lo que ya se ve.
// `lanzarCoach` se queda porque «Busca o pide algo» lo ofrece como orden, y ahora hace lo
// que se le pedia de verdad: abrir la ayuda de la pantalla en la que estas, sin sacarte de
// ella. La escucha components/ayuda/AyudaPantalla.web.tsx.

export const AYUDA_PANTALLA_EVENT = 'mecha-ayuda-pantalla';

export function lanzarCoach(_guiaId?: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(AYUDA_PANTALLA_EVENT));
}
