// Los numeros del mes de una persona. Antes `ocupacion` era su parte de las citas del salon (con una
// sola persona daba 100 %), el ticket medio dividia lo cobrado entre citas que aun no habian pasado,
// y si no habia cobros el precio de catalogo se presentaba como ingresos.
//
//   Ocupacion = minutos con clienta / minutos de su horario, en lo que va de mes. Del horario se
//               restan ausencias y cierres. De la cita cuenta lo que la ocupa de verdad
//               (ventanas_ocupadas): el reposo es tiempo libre, y una cita dentro de un reposo no
//               cuenta doble.
//   Cobrado   = lo que dice lib/metricasNegocio.ts: cobros, sin propina.
//   Previsto  = citas que faltan este mes a precio de catalogo. Se llama previsto.
import { esActiva } from '../citasMetrics';
import { ingresosPrevistosCents, ingresosRealesCents, numCobros, propinasCents, ticketMedioCents, type Cobro } from '../metricasNegocio';
import { esAusencia, esPendiente, type FilaBloqueo } from './ausencias';
import { aFecha, deFecha, diaProfesional, sumarDias, type Fecha } from './fechas';
import type { FilaCierre, FilaHorario } from './turnos';

export type Intervalo = { ini: number; fin: number };

/**
 * PostgREST corta en 1000 filas sin avisar, y un mes de citas de un salon con movimiento pasa de ahi:
 * la pantalla enseñaba cifras a medias como si fueran el total.
 */
export async function traerTodo<T>(pagina: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: unknown }>, tam = 1000): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; desde < 100000; desde += tam) {
    const { data, error } = await pagina(desde, desde + tam - 1);
    if (error) throw error;
    filas.push(...(data ?? []));
    if ((data?.length ?? 0) < tam) break;
  }
  return filas;
}

export function unirIntervalos(lista: Intervalo[]): Intervalo[] {
  const orden = lista.filter((i) => i.fin > i.ini).sort((a, b) => a.ini - b.ini);
  const fuera: Intervalo[] = [];
  for (const i of orden) {
    const u = fuera[fuera.length - 1];
    if (u && i.ini <= u.fin) u.fin = Math.max(u.fin, i.fin);
    else fuera.push({ ...i });
  }
  return fuera;
}

function restar(base: Intervalo[], quitar: Intervalo[]): Intervalo[] {
  let resto = unirIntervalos(base);
  for (const q of unirIntervalos(quitar)) {
    resto = resto.flatMap((t) => {
      if (q.fin <= t.ini || q.ini >= t.fin) return [t];
      const trozos: Intervalo[] = [];
      if (q.ini > t.ini) trozos.push({ ini: t.ini, fin: q.ini });
      if (q.fin < t.fin) trozos.push({ ini: q.fin, fin: t.fin });
      return trozos;
    });
  }
  return resto;
}

function intersecar(a: Intervalo[], b: Intervalo[]): Intervalo[] {
  const fuera: Intervalo[] = [];
  for (const x of a) {
    for (const y of b) {
      const ini = Math.max(x.ini, y.ini);
      const fin = Math.min(x.fin, y.fin);
      if (fin > ini) fuera.push({ ini, fin });
    }
  }
  return fuera;
}

const minutos = (lista: Intervalo[]) => lista.reduce((s, i) => s + (i.fin - i.ini), 0) / 60000;

// PostgREST devuelve el tstzmultirange como texto: {["2026-11-02 08:00:00+00","2026-11-02 08:35:00+00")}
export function parsearVentanas(texto: string | null | undefined): Intervalo[] {
  if (!texto) return [];
  const iso = (s: string) => new Date(s.trim().replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00')).getTime();
  const fuera: Intervalo[] = [];
  for (const m of texto.matchAll(/[[(]"?([^",]+)"?,"?([^",)\]]+)"?[)\]]/g)) {
    const ini = iso(m[1]);
    const fin = iso(m[2]);
    if (Number.isFinite(ini) && Number.isFinite(fin)) fuera.push({ ini, fin });
  }
  return fuera;
}

export type CitaMes = {
  id?: string;
  cliente_id?: string | null;
  servicio_id?: string | null;
  inicio: string;
  fin: string;
  fin_activa?: string | null;
  fin_espera?: string | null;
  ventanas_ocupadas?: string | null;
  estado?: string | null;
  cobrada?: boolean | null;
};

export function ventanasDeCita(c: CitaMes): Intervalo[] {
  const sellado = parsearVentanas(c.ventanas_ocupadas);
  if (sellado.length > 0) return sellado;
  const ms = (s: string) => new Date(s).getTime();
  const ini = ms(c.inicio);
  const fin = ms(c.fin);
  const finActiva = c.fin_activa ? ms(c.fin_activa) : fin;
  const finEspera = c.fin_espera ? ms(c.fin_espera) : finActiva;
  return [{ ini, fin: finActiva }, { ini: finEspera, fin }].filter((i) => i.fin > i.ini);
}

/** Tiempo en que le tocaba estar disponible entre dos instantes. */
export function horasDisponibles(a: {
  profesionalId: string; desde: Date; hasta: Date; horarios: FilaHorario[]; bloqueos: FilaBloqueo[]; cierres: FilaCierre[];
}): Intervalo[] {
  const tope = { ini: a.desde.getTime(), fin: a.hasta.getTime() };
  const turnos: Intervalo[] = [];
  const ultimo = aFecha(a.hasta);
  const propios = a.horarios.filter((h) => h.profesional_id === a.profesionalId);
  for (let f: Fecha = aFecha(a.desde); f <= ultimo; f = sumarDias(f, 1)) {
    if (a.cierres.some((c) => c.fecha === f)) continue;
    const dia = diaProfesional(f);
    for (const h of propios) {
      if (h.dia_semana !== dia) continue;
      turnos.push({ ini: deFecha(f, h.hora_inicio).getTime(), fin: deFecha(f, h.hora_fin).getTime() });
    }
  }
  const ausencias = a.bloqueos
    .filter((b) => b.profesional_id === a.profesionalId && esAusencia(b) && !esPendiente(b))
    .map((b) => ({ ini: new Date(b.inicio).getTime(), fin: new Date(b.fin).getTime() }));
  return intersecar(restar(turnos, ausencias), [tope]);
}

export type Ocupacion = { minutosCita: number; minutosHorario: number; pct: number | null };

export function ocupacion(a: {
  profesionalId: string; desde: Date; hasta: Date; horarios: FilaHorario[]; bloqueos: FilaBloqueo[]; cierres: FilaCierre[]; citas: CitaMes[];
}): Ocupacion {
  const disponible = horasDisponibles(a);
  const minutosHorario = Math.round(minutos(disponible));
  const conClienta = unirIntervalos(a.citas.filter((c) => esActiva(c)).flatMap(ventanasDeCita));
  const minutosCita = Math.round(minutos(intersecar(conClienta, disponible)));
  return { minutosCita, minutosHorario, pct: minutosHorario > 0 ? Math.round((minutosCita / minutosHorario) * 100) : null };
}

export type NumerosMes = {
  citasHechas: number;
  citasPorVenir: number;
  noVinieron: number;
  clientas: number;
  cobradoCents: number;
  propinasCents: number;
  ticketMedioCents: number;
  numCobros: number;
  previstoCents: number;
};

export function numerosDelMes(a: { citas: CitaMes[]; cobros: Cobro[]; ahora: Date; precioCents: (servicioId: string | null | undefined) => number }): NumerosMes {
  const ahora = a.ahora.getTime();
  const activas = a.citas.filter((c) => esActiva(c));
  const hechas = activas.filter((c) => new Date(c.inicio).getTime() <= ahora);
  const porVenir = activas.filter((c) => new Date(c.inicio).getTime() > ahora);
  return {
    citasHechas: hechas.length,
    citasPorVenir: porVenir.length,
    noVinieron: a.citas.filter((c) => c.estado === 'no_presentada').length,
    clientas: new Set(hechas.map((c) => c.cliente_id).filter(Boolean)).size,
    cobradoCents: ingresosRealesCents(a.cobros),
    propinasCents: propinasCents(a.cobros),
    ticketMedioCents: ticketMedioCents(a.cobros),
    numCobros: numCobros(a.cobros),
    previstoCents: ingresosPrevistosCents(porVenir.filter((c) => !c.cobrada), (c) => a.precioCents((c as CitaMes).servicio_id)),
  };
}
