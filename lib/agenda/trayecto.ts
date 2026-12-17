// El trayecto de una cita a domicilio, para pintarlo. La regla de que OCUPA vive en
// lib/retrasos.ts (ventanasActivas) y en la BD (citas.ventanas_ocupadas); esto solo dice
// donde cae cada tramo y como se llama.
import { bloqueaSolape } from '../constants.ts';
import { textoDuracion } from './reglasCita.ts';

export interface CitaConTrayecto {
  inicio: string;
  fin: string;
  estado?: string | null;
  domicilio?: boolean | null;
  traslado_antes_min?: number | null;
  traslado_despues_min?: number | null;
}

export interface TramoTrayecto {
  lado: 'ida' | 'vuelta';
  desdeMs: number;
  hastaMs: number;
  texto: string;
}

/** Ida y vuelta de la cita, o nada si es en el salon o ya no ocupa (cancelada, no vino). */
export function tramosDeTrayecto(c: CitaConTrayecto): TramoTrayecto[] {
  if (!c.domicilio || !bloqueaSolape(c.estado)) return [];
  const antes = Number(c.traslado_antes_min) || 0;
  const despues = Number(c.traslado_despues_min) || 0;
  const ini = Date.parse(c.inicio);
  const fin = Date.parse(c.fin);
  const tramos: TramoTrayecto[] = [];
  if (antes > 0) tramos.push({ lado: 'ida', desdeMs: ini - antes * 60_000, hastaMs: ini, texto: `Ida · ${textoDuracion(antes)}` });
  if (despues > 0) tramos.push({ lado: 'vuelta', desdeMs: fin, hastaMs: fin + despues * 60_000, texto: `Vuelta · ${textoDuracion(despues)}` });
  return tramos;
}
