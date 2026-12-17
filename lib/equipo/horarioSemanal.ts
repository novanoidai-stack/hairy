// Plantilla semanal de una persona: validar lo que se escribe y decidir que filas tocar.
//
// Guardar borraba el dia y luego insertaba: si el insert fallaba, esa persona se quedaba sin horario
// y sin reservas ese dia, sin que nadie lo hubiera pedido. Ahora primero se escribe lo nuevo (upsert
// sobre la clave unica profesional + dia + turno) y solo despues se quita lo que sobra.
import type { FilaHorario, FilaSalon } from './turnos';

export type Jornada = { entrada: string; salida: string; pausa: { ini: string; fin: string } | null };

export const horaDe = (h: string | null | undefined): string => (h ?? '').slice(0, 5);

export function errorDeJornada(j: Jornada): string | null {
  if (!j.entrada || !j.salida) return 'Indica la hora de entrada y la de salida.';
  if (j.entrada >= j.salida) return 'La salida tiene que ser posterior a la entrada.';
  if (j.pausa) {
    if (!j.pausa.ini || !j.pausa.fin) return 'Indica cuándo empieza y acaba la pausa.';
    if (!(j.entrada < j.pausa.ini && j.pausa.ini < j.pausa.fin && j.pausa.fin < j.salida)) {
      return 'La pausa tiene que caer dentro de la jornada, con entrada, pausa y salida en orden.';
    }
  }
  return null;
}

/** Lo que hay guardado para un dia, como jornada. */
export function jornadaDeFilas(filas: FilaHorario[]): Jornada | null {
  const orden = [...filas].sort((a, b) => (a.turno ?? 1) - (b.turno ?? 1));
  if (orden.length === 0) return null;
  const ultima = orden[orden.length - 1];
  return {
    entrada: horaDe(orden[0].hora_inicio),
    salida: horaDe(ultima.hora_fin),
    pausa: orden.length > 1 ? { ini: horaDe(orden[0].hora_fin), fin: horaDe(ultima.hora_inicio) } : null,
  };
}

/** Un dia vacio se abre con el horario del salon: es lo que se va a escribir casi siempre. */
export function jornadaDelSalon(dia: FilaSalon | null): Jornada {
  const pausa = dia?.pausa_inicio && dia?.pausa_fin ? { ini: horaDe(dia.pausa_inicio), fin: horaDe(dia.pausa_fin) } : null;
  return { entrada: horaDe(dia?.apertura) || '09:00', salida: horaDe(dia?.cierre) || '18:00', pausa };
}

export type FilaNueva = { profesional_id: string; dia_semana: number; turno: number; hora_inicio: string; hora_fin: string };

export function planDeJornada(existentes: FilaHorario[], profesionalId: string, dias: number[], j: Jornada): { guardar: FilaNueva[]; borrar: string[] } {
  const guardar: FilaNueva[] = [];
  const borrar: string[] = [];
  for (const dia of dias) {
    if (j.pausa) {
      guardar.push({ profesional_id: profesionalId, dia_semana: dia, turno: 1, hora_inicio: j.entrada, hora_fin: j.pausa.ini });
      guardar.push({ profesional_id: profesionalId, dia_semana: dia, turno: 2, hora_inicio: j.pausa.fin, hora_fin: j.salida });
    } else {
      guardar.push({ profesional_id: profesionalId, dia_semana: dia, turno: 1, hora_inicio: j.entrada, hora_fin: j.salida });
      for (const h of existentes) {
        if (h.profesional_id === profesionalId && h.dia_semana === dia && (h.turno ?? 1) === 2 && h.id) borrar.push(h.id);
      }
    }
  }
  return { guardar, borrar };
}

export const idsDeDias = (existentes: FilaHorario[], profesionalId: string, dias: number[]): string[] =>
  existentes.filter((h) => h.profesional_id === profesionalId && dias.includes(h.dia_semana) && h.id).map((h) => h.id as string);
