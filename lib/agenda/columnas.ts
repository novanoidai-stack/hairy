// Que columnas tiene el dia.
//
// Dos cosas que antes podian esconder una cita sin decir nada, y que aqui no pasan:
//   - Vacaciones: se quitaba la columna con que un bloqueo tocara el dia, aunque
//     acabara a las 10:00, y las citas de ese dia desaparecian con ella.
//   - Un profesional dado de baja seguia teniendo citas futuras, pero al no estar
//     `activo` no tenia columna: las citas existian y no se veian en ningun sitio.
// Una cita viva siempre tiene sitio.

import { sinCarrilPropio } from '../constants.ts';
import { enDia, type RangoDia } from './tiempo.ts';

export interface ProfesionalColumna {
  id: string;
  nombre: string;
  activo?: boolean | null;
  [campo: string]: unknown;
}

export const COLUMNA_SIN_ASIGNAR = 'sin-asignar';

export interface EntradaColumnas<P extends ProfesionalColumna> {
  dia: Date;
  rango: RangoDia;
  profesionales: P[];
  /** Id del profesional enfocado, o 'todos'. */
  foco: string;
  citasDelDia: { profesional_id?: string | null; estado?: string | null }[];
  bloqueos: { profesional_id?: string | null; tipo?: string | null; inicio: string; fin: string }[];
}

export interface ColumnasDelDia<P> {
  columnas: P[];
  /** De vacaciones todo el dia y sin citas: sin columna, pero se sabe que existe. */
  ausentes: P[];
  /** Hay citas sin profesional: necesitan una columna propia para poder verse. */
  haySinAsignar: boolean;
}

export function columnasDelDia<P extends ProfesionalColumna>(e: EntradaColumnas<P>): ColumnasDelDia<P> {
  const vivas = new Set(
    e.citasDelDia.filter((c) => !sinCarrilPropio(c.estado)).map((c) => c.profesional_id ?? ''),
  );
  const iniMs = enDia(e.dia, e.rango.iniMin).getTime();
  const finMs = enDia(e.dia, e.rango.finMin).getTime();
  const fueraTodoElDia = (id: string) =>
    e.bloqueos.some(
      (b) =>
        b.tipo === 'vacaciones' &&
        b.profesional_id === id &&
        new Date(b.inicio).getTime() <= iniMs &&
        new Date(b.fin).getTime() >= finMs,
    );

  const conSitio = e.profesionales.filter((p) => p.activo !== false || vivas.has(p.id));
  const ausentes: P[] = [];
  const presentes: P[] = [];
  for (const p of conSitio) {
    if (fueraTodoElDia(p.id) && !vivas.has(p.id)) ausentes.push(p);
    else presentes.push(p);
  }

  const columnas = e.foco === 'todos' ? presentes : presentes.filter((p) => p.id === e.foco);
  return {
    columnas,
    ausentes: e.foco === 'todos' ? ausentes : [],
    haySinAsignar: vivas.has(''),
  };
}

/** Coloca los profesionales segun el orden guardado. Los que no estan van al final. */
export function aplicarOrden<P extends { id: string }>(lista: P[], ids: string[]): P[] {
  if (ids.length < 2) return lista;
  const rango = (id: string) => {
    const i = ids.indexOf(id);
    return i === -1 ? ids.length : i;
  };
  return [...lista].sort((a, b) => rango(a.id) - rango(b.id));
}

/** Orden nuevo tras mover una columna un puesto a la izquierda o a la derecha. */
export function moverColumna(ids: string[], id: string, dir: -1 | 1): string[] {
  const i = ids.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return ids;
  const copia = [...ids];
  copia.splice(j, 0, copia.splice(i, 1)[0]);
  return copia;
}

/**
 * Nombre corto para la cabecera: el primero, salvo que se repita. Dos Marias se
 * distinguen por la inicial del apellido y, si no hay, por su rol.
 */
export function nombreCorto(
  p: { nombre: string; rol?: string | null },
  todos: { nombre: string }[],
): string {
  const partes = p.nombre.trim().split(/\s+/);
  const repetido = todos.filter((x) => x.nombre.trim().split(/\s+/)[0] === partes[0]).length > 1;
  if (repetido && partes[1]) return `${partes[0]} ${partes[1].charAt(0)}.`;
  if (repetido && p.rol) return `${partes[0]} (${p.rol.split(' ')[0]})`;
  return partes[0];
}

export function iniciales(nombre: string | null | undefined): string {
  return (
    (nombre || '?')
      .trim()
      .split(/\s+/)
      .map((w) => w[0])
      .filter(Boolean)
      .slice(0, 2)
      .join('')
      .toUpperCase() || '?'
  );
}
