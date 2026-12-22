// La leyenda de la agenda: que significa cada forma, con las mismas reglas que pintan la rejilla.
// La forma de una cita la decide formaDeCita; aqui solo se cuenta y se explica. Si la leyenda
// tuviera sus propias reglas, un dia contaria algo distinto de lo que se ve.
import { formaDeCita, type ModoForma } from './formaCita.ts';
import type { CitaParaEstado } from './estadoCita.ts';
import { voz } from '../negocio/voz.ts';
import { local } from '../negocio/local.ts';

/** Las formas de una cita, en el orden en que pasa por ellas. `sin_cobrar` es la terminada con cobro pendiente. */
export type FormaLeyenda = 'sin_confirmar' | 'confirmada' | 'en_salon' | 'sin_cobrar' | 'cobrada' | 'no_vino';

export type CuentaFormas = Record<FormaLeyenda, number>;

export function contarFormas(citas: CitaParaEstado[], nowMs: number, modo: ModoForma = {}): CuentaFormas {
  const cuenta: CuentaFormas = { sin_confirmar: 0, confirmada: 0, en_salon: 0, sin_cobrar: 0, cobrada: 0, no_vino: 0 };
  for (const c of citas) {
    const v = formaDeCita(c, nowMs, modo);
    if (v.forma === 'cancelada') continue;
    // Una terminada sin nada pendiente (el salon no cobra aqui) esta tan cerrada como una cobrada.
    if (v.forma === 'terminada') cuenta[v.pendienteCobro ? 'sin_cobrar' : 'cobrada'] += 1;
    else cuenta[v.forma] += 1;
  }
  return cuenta;
}

export interface EntradaLeyenda {
  id: string;
  titulo: string;
  texto: string;
}

export interface OpcionesLeyenda {
  /** No marca llegadas: la tarjeta negra dice «En curso». */
  porHora?: boolean;
  /** No cobra en Mecha: no existe «Sin cobrar». */
  sinCobros?: boolean;
  /** Modulos del negocio (lib/negocio/perfil.ts). */
  fases?: boolean;
  domicilio?: boolean;
}

export function formasDeLeyenda(o: OpcionesLeyenda = {}): (EntradaLeyenda & { id: FormaLeyenda })[] {
  const filas: (EntradaLeyenda & { id: FormaLeyenda })[] = [
    { id: 'sin_confirmar', titulo: 'Sin confirmar', texto: 'Está pedida y falta confirmarla.' },
    { id: 'confirmada', titulo: 'Confirmada', texto: 'Va a venir.' },
    o.porHora
      ? { id: 'en_salon', titulo: 'En curso', texto: 'Es su hora: está en silla.' }
      : { id: 'en_salon', titulo: local('En el salón'), texto: 'Ha llegado y está en silla.' },
    { id: 'sin_cobrar', titulo: 'Sin cobrar', texto: 'Ha terminado y falta cobrarla.' },
    o.sinCobros
      ? { id: 'cobrada', titulo: 'Terminada', texto: 'Ya ha pasado.' }
      : { id: 'cobrada', titulo: 'Cobrada', texto: 'Cerrada: no queda nada por hacer.' },
    { id: 'no_vino', titulo: 'No vino', texto: 'No se presentó.' },
  ];
  return o.sinCobros ? filas.filter((f) => f.id !== 'sin_cobrar') : filas;
}

/** Lo que se ve dentro o alrededor de una cita. */
export function piezasDeLeyenda(o: OpcionesLeyenda = {}): EntradaLeyenda[] {
  const piezas: (EntradaLeyenda | null)[] = [
    o.fases ? { id: 'reposo', titulo: 'Reposo', texto: 'Quien atiende queda libre: pulsa encima para meter otra cita.' } : null,
    { id: 'cadena', titulo: 'Cadena', texto: voz('La línea une las citas de una misma clienta con varios profesionales.', 'La línea une las citas de un mismo cliente con varios profesionales.') },
    o.domicilio ? { id: 'trayecto', titulo: 'Trayecto', texto: 'Ida o vuelta de una cita a domicilio. Ahí no cabe otra.' } : null,
    { id: 'pausa', titulo: 'Pausa o bloqueo', texto: 'Descanso o ausencia. Ahí no se da cita.' },
    { id: 'fuera', titulo: 'Fuera de horario', texto: 'Quien atiende no trabaja a esa hora.' },
    { id: 'ahora', titulo: 'Ahora', texto: 'La línea marca la hora que es.' },
  ];
  return piezas.filter((p): p is EntradaLeyenda => p !== null);
}

/** Las marcas pequenas que lleva una tarjeta al lado del nombre. */
export function marcasDeLeyenda(o: OpcionesLeyenda = {}): EntradaLeyenda[] {
  const marcas: (EntradaLeyenda | null)[] = [
    { id: 'alergia', titulo: 'Alergias', texto: 'Tiene alergias anotadas en su ficha.' },
    { id: 'senal', titulo: 'Señal sin pagar', texto: 'Se le pidió una señal y aún no la ha pagado.' },
    o.domicilio ? { id: 'domicilio', titulo: 'A domicilio', texto: local('La cita es fuera del salón.') } : null,
  ];
  return marcas.filter((m): m is EntradaLeyenda => m !== null);
}
