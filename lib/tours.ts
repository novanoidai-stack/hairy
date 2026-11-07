// Los tours ya no existen: nadie necesita que le lleven de la mano por tres botones. Este
// fichero se queda vacio solo porque ChispaPanel lo importa, y ese panel lo retira el frente
// Chispa. Al integrarlo, se borra.

export interface Tour {
  id: string;
  titulo: string;
  descripcion: string;
}

export const TOURS: Tour[] = [];

export const tourPorId = (_id: string): Tour | undefined => undefined;
export const leerProgresoTour = (): { id: string; idx: number } | null => null;
export const lanzarTour = (_id: string): void => {};
export const reanudarTour = (): boolean => false;
