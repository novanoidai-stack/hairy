// Vista previa de Inicio sin cuenta ni backend. Solo existe en localhost: en cualquier
// otro dominio esto devuelve null y la ruta se porta como siempre. El resto de la
// aplicacion no sabe nada de ella: lo unico que cambia es que puerto se le da a la pantalla.

export type VistaPrevia =
  | 'nuevo' | 'ilegible' | 'sin-conexion' | 'solo' | 'quince' | 'volver'
  | 'empleado' | 'configurado' | 'demo' | 'listo';

const VISTAS: VistaPrevia[] = ['nuevo', 'ilegible', 'sin-conexion', 'solo', 'quince', 'volver', 'empleado', 'configurado', 'demo', 'listo'];

export function esLocal(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

export function vistaDesde(hostname: string, search: string): VistaPrevia | null {
  if (!esLocal(hostname)) return null;
  const v = new URLSearchParams(search).get('vista');
  return v && (VISTAS as string[]).includes(v) ? (v as VistaPrevia) : null;
}

export function vistaPrevia(): VistaPrevia | null {
  if (typeof window === 'undefined') return null;
  return vistaDesde(window.location.hostname, window.location.search);
}

export function esRutaVistaPrevia(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.pathname.replace(/\/$/, '').endsWith('/inicio') && vistaPrevia() !== null;
}
