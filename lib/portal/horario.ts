// Si el local esta abierto ahora, hasta que hora y cuando vuelve a abrir. Se cuenta con el reloj del
// local, nunca con el del movil: quien lo mira desde Canarias tiene que leer la hora de Madrid.
//
// El instante se pasa una sola vez a la hora del local y desde ahi solo se comparan minutos de reloj
// de pared, que es lo que pone en la puerta. Por eso el cambio de hora no estorba.

import { claveDia, sumarDias } from './tiempo';
import type { DiaHorario } from './web';

export interface Apertura {
  horario: DiaHorario[];
  // Dias sueltos en que no abre ('AAAA-MM-DD').
  cierres: string[];
  zona: string;
}

// Minutos desde las 0:00 de ese dia. Si cierra de madrugada, `cierra` pasa de 1440.
export interface Tramo {
  abre: number;
  cierra: number;
}

export type EstadoLocal =
  | { abierto: true; hasta: string }
  | { abierto: false; abre: { clave: string; hora: string } | null };

const DIA = 1440;

function minutos(hora: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(hora ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** 600 -> «10:00», 570 -> «9:30». Pasada la medianoche vuelve a empezar. */
export function horaDe(min: number): string {
  return `${Math.floor(min / 60) % 24}:${String(min % 60).padStart(2, '0')}`;
}

/** 0 = lunes, como negocio_horarios. */
export function diaSemana(clave: string): number {
  const [y, m, d] = clave.split('-').map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

export function tramosDe(d: DiaHorario | undefined): Tramo[] {
  const abre = minutos(d?.apertura);
  let cierra = minutos(d?.cierre);
  if (!d?.abierto || abre === null || cierra === null) return [];
  if (cierra <= abre) cierra += DIA;
  const desde = minutos(d.pausa_inicio);
  const hasta = minutos(d.pausa_fin);
  // Una pausa del reves o fuera del horario no parte el dia.
  if (desde === null || hasta === null || desde <= abre || hasta <= desde || hasta >= cierra) return [{ abre, cierra }];
  return [{ abre, cierra: desde }, { abre: hasta, cierra }];
}

function tramosSemana(a: Apertura, clave: string): Tramo[] {
  return tramosDe(a.horario.find((h) => h.dia === diaSemana(clave)));
}

function tramosDelDia(a: Apertura, clave: string): Tramo[] {
  return a.cierres.includes(clave) ? [] : tramosSemana(a, clave);
}

function minutoDelDia(ahora: Date, zona: string): number {
  const hora = new Intl.DateTimeFormat('en-GB', { timeZone: zona, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ahora);
  return minutos(hora) ?? 0;
}

/** Null: no ha puesto horario, y entonces no se dice nada. */
export function estadoLocal(a: Apertura, ahora: Date): EstadoLocal | null {
  if (!a.horario.some((h) => tramosDe(h).length > 0)) return null;
  const hoy = claveDia(ahora, a.zona);
  const min = minutoDelDia(ahora, a.zona);
  // A la una de la madrugada puede seguir abierto lo de anoche.
  const anoche = tramosDelDia(a, sumarDias(hoy, -1)).find((t) => min < t.cierra - DIA);
  if (anoche) return { abierto: true, hasta: horaDe(anoche.cierra) };

  const este = tramosDelDia(a, hoy).find((t) => t.abre <= min && min < t.cierra);
  if (este) return { abierto: true, hasta: horaDe(este.cierra) };

  for (let d = 0; d <= 60; d += 1) {
    const clave = sumarDias(hoy, d);
    const proximo = tramosDelDia(a, clave).find((t) => d > 0 || t.abre > min);
    if (proximo) return { abierto: false, abre: { clave, hora: horaDe(proximo.abre) } };
  }
  return { abierto: false, abre: null };
}

/**
 * Los dias sueltos que cierra, con los seguidos juntos: [desde, hasta]. El domingo que ya cierra
 * siempre no se anuncia, y tampoco parte en dos unas vacaciones.
 */
export function cierresSeguidos(a: Apertura, desde: string): [string, string][] {
  const fechas = [...new Set(a.cierres)].filter((c) => c >= desde && tramosSemana(a, c).length > 0).sort();
  const grupos: [string, string][] = [];
  for (const f of fechas) {
    const ultimo = grupos[grupos.length - 1];
    let sigue = ultimo ? sumarDias(ultimo[1], 1) : f;
    while (ultimo && sigue < f && tramosSemana(a, sigue).length === 0) sigue = sumarDias(sigue, 1);
    if (ultimo && sigue === f) ultimo[1] = f;
    else grupos.push([f, f]);
  }
  return grupos;
}
