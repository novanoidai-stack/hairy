// El estado de una cita en una palabra y con su color, igual en todas las listas. En la rejilla
// lo dice la forma de la tarjeta; en una lista de cuarenta filas hace falta encontrarlo sin leer.
import type { VistaForma } from '@/lib/agenda/formaCita';

export function EstadoCita({ vista }: { vista: VistaForma }) {
  return (
    <span className="ag-estado" data-forma={vista.pendienteCobro ? 'sin_cobrar' : vista.forma}>
      {vista.etiqueta || 'Confirmada'}
    </span>
  );
}
