// Todo lo que hace falta saber de un dia para pintarlo y para soltar una cita en el.
//
// Sale de los useMemo de AgendaCalendar para que valga para cualquier dia, no solo para el
// que se esta mirando: la semana tiene siete y una cita puede caer en cualquiera. Con un
// solo camino, la regla de solapes y las franjas son las mismas en el dia y en la semana.
// Antes, mover a otro dia se saltaba la decision y solo miraba la base de datos.

import {
  cierreDe,
  franjasDeProfesional,
  horarioSalonDe,
  salonCerradoElDia,
  type CierreSalon,
  type Franja,
  type HorarioSalon,
  type TurnoProfesional,
} from './franjas.ts';
import { enDia, horaAMinutos, mismoDia, rangoDelDia, type RangoDia } from './tiempo.ts';

export interface EntradaContexto<C> {
  citas: C[];
  horarios: HorarioSalon[];
  horariosProf: (TurnoProfesional & { dia_semana?: number | null })[];
  cierres: CierreSalon[];
  bloqueos: Parameters<typeof franjasDeProfesional>[0]['bloqueos'];
  mostrarFueraDeHorario?: boolean;
}

export interface ContextoDia<C> {
  dia: Date;
  /** Todas las del dia, sin filtrar: un filtro no libera un hueco. */
  citasDia: C[];
  horarioSalon: HorarioSalon | null;
  cierre: CierreSalon | null;
  cerrado: boolean;
  rango: RangoDia;
  aperturaMs: number;
  cierreMs: number;
  franjasDe: (profesionalId: string) => Franja[];
}

export function contextoDelDia<C extends { inicio: string; fin: string }>(
  dia: Date,
  e: EntradaContexto<C>,
  /** La semana pinta todos los dias con las mismas horas: si no, no se podrian comparar. */
  rangoFijo?: RangoDia,
): ContextoDia<C> {
  const citasDia = e.citas.filter((c) => mismoDia(new Date(c.inicio), dia));
  const horarioSalon = horarioSalonDe(e.horarios, dia);
  const cierre = cierreDe(e.cierres, dia);
  const rango =
    rangoFijo ??
    rangoDelDia({
      dia,
      horarioSalon,
      turnos: e.horariosProf.filter((t) => t.dia_semana === dia.getDay()),
      citas: citasDia,
      mostrarFueraDeHorario: e.mostrarFueraDeHorario,
    });
  const apertura = horaAMinutos(horarioSalon?.apertura);
  const cierreMin = horaAMinutos(horarioSalon?.cierre);
  const hechas = new Map<string, Franja[]>();
  return {
    dia,
    citasDia,
    horarioSalon,
    cierre,
    cerrado: salonCerradoElDia(horarioSalon, cierre),
    rango,
    aperturaMs: enDia(dia, apertura ?? rango.iniMin).getTime(),
    cierreMs: enDia(dia, cierreMin ?? rango.finMin).getTime(),
    franjasDe: (profesionalId) => {
      let f = hechas.get(profesionalId);
      if (!f) {
        f = franjasDeProfesional({
          dia,
          rango,
          profesionalId,
          turnos: e.horariosProf,
          horarioSalon,
          cierre,
          bloqueos: e.bloqueos,
        });
        hechas.set(profesionalId, f);
      }
      return f;
    },
  };
}

/** Las horas que abarcan varios dias. Un dia cerrado y sin citas no cuenta. */
export function rangoComun(dias: { cerrado: boolean; citasDia: unknown[]; rango: RangoDia }[]): RangoDia {
  const utiles = dias.filter((d) => !d.cerrado || d.citasDia.length > 0);
  const lista = utiles.length > 0 ? utiles : dias;
  return {
    iniMin: Math.min(...lista.map((d) => d.rango.iniMin)),
    finMin: Math.max(...lista.map((d) => d.rango.finMin)),
  };
}

/** Un dia sin nada que enseñar se pliega: le deja el sitio a los que si trabajan. */
export function diaPlegado(d: { cerrado: boolean; citasDia: { estado?: string | null }[] }): boolean {
  return d.cerrado && !d.citasDia.some((c) => c.estado !== 'cancelada');
}
