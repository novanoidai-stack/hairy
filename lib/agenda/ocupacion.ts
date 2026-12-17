// Cuanto de un dia esta ocupado, de verdad.
//
// Antes era una regla de tres contra 8 citas por persona: un dia de tintes largos y uno de
// cortes rapidos salian igual, y el que trabajaba media jornada parecia medio vacio. Aqui
// se cuentan minutos de trabajo sobre las horas en las que cada persona puede trabajar.
//
//   - El reposo no ocupa: en el cabe otra cita, y la que entre si cuenta.
//   - Lo que no se puede reservar (cierre, fuera de turno, bloqueos) no es capacidad.
//   - Dos citas a la vez no cuentan doble: la persona solo tiene un tiempo.

import { bloqueaSolape } from '../constants.ts';
import type { ContextoDia } from './contextoDia.ts';
import { tramosDeCita, type CitaConFases } from './reposos.ts';
import { minutosEnDia } from './tiempo.ts';

type Intervalo = [number, number];

export interface OcupacionDia {
  /** Minutos en los que el equipo puede trabajar ese dia. */
  capacidadMin: number;
  /** De esos, los que tienen trabajo encima. */
  ocupadoMin: number;
  /** De 0 a 1. Sin capacidad, 0: no hay nada que llenar. */
  fraccion: number;
  /** Citas que siguen en pie. */
  citas: number;
}

function unir(lista: Intervalo[]): Intervalo[] {
  const res: Intervalo[] = [];
  for (const [a, b] of [...lista].sort((x, y) => x[0] - y[0])) {
    const ultimo = res[res.length - 1];
    if (ultimo && a <= ultimo[1]) ultimo[1] = Math.max(ultimo[1], b);
    else res.push([a, b]);
  }
  return res;
}

/** Lo que queda de `base` al quitarle `quitar`, ya unidos. */
function restar(base: Intervalo, quitar: Intervalo[]): Intervalo[] {
  const res: Intervalo[] = [];
  let desde = base[0];
  for (const [a, b] of quitar) {
    if (b <= desde) continue;
    if (a >= base[1]) break;
    if (a > desde) res.push([desde, a]);
    desde = Math.max(desde, b);
  }
  if (desde < base[1]) res.push([desde, base[1]]);
  return res;
}

function minutosComunes(a: Intervalo[], b: Intervalo[]): number {
  let total = 0;
  for (const [x1, x2] of a) {
    for (const [y1, y2] of b) total += Math.max(0, Math.min(x2, y2) - Math.max(x1, y1));
  }
  return total;
}

interface CitaOcupacion extends CitaConFases {
  estado?: string | null;
  profesional_id?: string | null;
}

export function ocupacionDelDia<C extends CitaOcupacion>(
  ctx: Pick<ContextoDia<C>, 'dia' | 'citasDia' | 'rango' | 'franjasDe'>,
  /** Quien cuenta: el equipo del dia, o la persona enfocada. */
  profesionales: { id: string }[],
  /** Los filtros de la agenda: con uno puesto, cuanto de lo ocupado es eso. */
  pasa: (c: C) => boolean = () => true,
): OcupacionDia {
  const { dia, citasDia, rango } = ctx;
  const vivas = citasDia.filter((c) => bloqueaSolape(c.estado));
  let capacidadMin = 0;
  let ocupadoMin = 0;
  for (const p of profesionales) {
    const cerrado = unir(ctx.franjasDe(p.id).map((f) => [f.iniMin, f.finMin] as Intervalo));
    const libre = restar([rango.iniMin, rango.finMin], cerrado);
    capacidadMin += libre.reduce((s, [a, b]) => s + b - a, 0);
    const trabajo = vivas
      .filter((c) => c.profesional_id === p.id && pasa(c))
      .flatMap((c) => tramosDeCita(c).filter((t) => t.tipo !== 'reposo'))
      .map((t) => [minutosEnDia(t.iniMs, dia), minutosEnDia(t.finMs, dia)] as Intervalo);
    ocupadoMin += minutosComunes(unir(trabajo), libre);
  }
  const ids = new Set(profesionales.map((p) => p.id));
  return {
    capacidadMin,
    ocupadoMin,
    fraccion: capacidadMin > 0 ? Math.min(1, ocupadoMin / capacidadMin) : 0,
    citas: vivas.filter((c) => ids.has(c.profesional_id ?? '') && pasa(c)).length,
  };
}

/** Por debajo de esto no entra ni un corte: el dia esta lleno aunque sobren minutos. */
const LLENO_MIN = 15;

/** Lo que aun se puede vender de un dia. Vacio si el dia no tiene capacidad. */
export function textoLibre(o: OcupacionDia): string {
  if (o.capacidadMin <= 0) return '';
  const libre = o.capacidadMin - o.ocupadoMin;
  if (libre < LLENO_MIN) return 'Lleno';
  if (libre < 60) return `${Math.round(libre)} min libres`;
  const horas = Math.floor(libre / 60);
  return `${horas} h libre${horas === 1 ? '' : 's'}`;
}

/** «Sin Sofía», «Sin Sofía y Ana», «Faltan 3». Para una celda del mes. */
export function textoFaltan(nombres: string[]): string {
  const primeros = nombres.map((n) => n.split(' ')[0]);
  if (primeros.length === 0) return '';
  if (primeros.length === 1) return `Sin ${primeros[0]}`;
  if (primeros.length === 2) return `Sin ${primeros[0]} y ${primeros[1]}`;
  return `Faltan ${primeros.length}`;
}
