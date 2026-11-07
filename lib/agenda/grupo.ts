// Reserva de grupo: se parte de la hora a la que todas tienen que estar listas y se
// cuenta hacia atras. Misma cuenta que `crear_reserva_grupo_hacia_atras`, para poder
// enseñar a que hora empieza cada una antes de guardar.
import { MIN } from './reglasCita.ts';

export interface IntegranteGrupo {
  duracion_min: number;
  desfase_antes_fin_min: number;
}

export function horarioIntegrante(i: IntegranteGrupo, finObjetivo: Date): { inicio: Date; fin: Date } {
  const fin = new Date(finObjetivo.getTime() - (i.desfase_antes_fin_min || 0) * MIN);
  return { inicio: new Date(fin.getTime() - (i.duracion_min || 0) * MIN), fin };
}

/** Lo que hay que corregir antes de guardar, o null. */
export function errorDeGrupo(
  nombre: string,
  integrantes: Array<{ nombre?: string; servicio_id?: string; profesional_id?: string; duracion_min?: number }>,
): string | null {
  if (!nombre.trim()) return 'Ponle un nombre al grupo.';
  if (integrantes.length === 0) return 'Añade al menos una persona.';
  const i = integrantes.findIndex((x) => !x.servicio_id || !x.profesional_id);
  if (i >= 0) return `${integrantes[i].nombre?.trim() || `La persona ${i + 1}`} necesita servicio y profesional.`;
  const j = integrantes.findIndex((x) => !(Number(x.duracion_min) > 0));
  if (j >= 0) return `${integrantes[j].nombre?.trim() || `La persona ${j + 1}`} necesita una duración.`;
  return null;
}
