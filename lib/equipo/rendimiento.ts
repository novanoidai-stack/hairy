// Rendimiento del equipo: del ranking de la base de datos a una lectura que se entienda.
//
// Va en funciones puras porque aqui es facil enganarse con los numeros. Un mes en curso comparado
// con el mes anterior entero siempre "baja"; un euro por hora con cinco minutos fichados sale
// disparado; y quien no ha hecho nada no es el ultimo del ranking, es que no hay nada que decir.
// De comisiones aqui no se calcula nada: viven en su pestana y salen de la base de datos.
import { contar, formatEUR, formatEuros, formatNumero, formatPct } from '../dinero';

export type Periodo = 'hoy' | 'semana' | 'mes';
export type Orden = 'ingresos' | 'servicios' | 'horas' | 'productivo';
export type Metrica = Orden;

export type Rango = { desde: Date; hasta: Date };

export type Rangos = {
  actual: Rango;
  /** El mismo trozo del periodo anterior: es contra lo que se puede comparar. */
  anterior: Rango;
  /** El periodo anterior entero, para dibujar a donde llego. */
  anteriorCompleto: Rango;
};

const DIA_MS = 86_400_000;
const inicioDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const sumarDias = (d: Date, n: number) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
const diasEntre = (a: Date, b: Date) => Math.round((inicioDia(b).getTime() - inicioDia(a).getTime()) / DIA_MS);

/**
 * Lo que va de periodo contra lo mismo del periodo anterior.
 *
 * Hoy se compara con el mismo dia de la semana pasada, no con ayer: un martes no se parece a un
 * sabado. Si hoy es 31 y el mes pasado tuvo 28 dias, el mes pasado ya habia terminado a estas
 * alturas, asi que cuenta entero.
 */
export function rangosComparables(periodo: Periodo, ahora: Date = new Date()): Rangos {
  if (periodo === 'hoy') {
    const desde = inicioDia(ahora);
    const anteriorDesde = sumarDias(desde, -7);
    return {
      actual: { desde, hasta: ahora },
      anterior: { desde: anteriorDesde, hasta: sumarDias(ahora, -7) },
      anteriorCompleto: { desde: anteriorDesde, hasta: sumarDias(desde, -6) },
    };
  }
  if (periodo === 'semana') {
    const desde = sumarDias(inicioDia(ahora), -((ahora.getDay() + 6) % 7));
    const anteriorDesde = sumarDias(desde, -7);
    return {
      actual: { desde, hasta: ahora },
      anterior: { desde: anteriorDesde, hasta: sumarDias(ahora, -7) },
      anteriorCompleto: { desde: anteriorDesde, hasta: desde },
    };
  }
  const y = ahora.getFullYear();
  const m = ahora.getMonth();
  const desde = new Date(y, m, 1);
  const anteriorDesde = new Date(y, m - 1, 1);
  const ultimoDiaAnterior = new Date(y, m, 0).getDate();
  const hasta = ahora.getDate() > ultimoDiaAnterior
    ? desde
    : new Date(y, m - 1, ahora.getDate(), ahora.getHours(), ahora.getMinutes(), ahora.getSeconds(), ahora.getMilliseconds());
  return {
    actual: { desde, hasta: ahora },
    anterior: { desde: anteriorDesde, hasta },
    anteriorCompleto: { desde: anteriorDesde, hasta: desde },
  };
}

const DIA_SEMANA = new Intl.DateTimeFormat('es-ES', { weekday: 'long' });

/** "que el viernes pasado a esta hora": el final de la frase de comparacion. */
export function contraQue(periodo: Periodo, ahora: Date = new Date()): string {
  if (periodo === 'hoy') return `que el ${DIA_SEMANA.format(ahora)} pasado a esta hora`;
  return periodo === 'semana' ? 'que la semana pasada a estas alturas' : 'que el mes pasado a estas alturas';
}

/** La nota corta de la lista: tiene que caber al lado del titulo en un movil. */
export function notaComparacion(periodo: Periodo, ahora: Date = new Date()): string {
  if (periodo === 'hoy') return `Contra el ${DIA_SEMANA.format(ahora)} pasado`;
  return periodo === 'semana' ? 'Contra la semana pasada' : 'Contra el mes pasado';
}

export const NOMBRE_PERIODO: Record<Periodo, string> = { hoy: 'Hoy', semana: 'Esta semana', mes: 'Este mes' };
const PERIODO_MINUSCULA: Record<Periodo, string> = { hoy: 'hoy', semana: 'esta semana', mes: 'este mes' };

// ---------------------------------------------------------------------------
// De la fila del ranking a lo que se ensena
// ---------------------------------------------------------------------------
export type FilaRanking = {
  id: string;
  nombre: string;
  horas: number;
  citas_completadas: number;
  ingresos_cents: number;
  propinas_cents?: number | null;
  cobros_count?: number | null;
  reposo_total_min: number;
  reposo_usado_min: number;
  servicios_top?: Array<{ nombre: string; count: number }> | null;
};

export type Cuenta = {
  /** Lo cobrado sin la propina, que va siempre aparte. */
  ingresosCents: number;
  propinasCents: number;
  citas: number;
  cobros: number;
  horas: number;
  /** Null si no hay cobros: un ticket de cero no existe. */
  ticketCents: number | null;
  /** Null sin horas fichadas de verdad. */
  euroHoraCents: number | null;
  /** Null si no ha tenido reposos. */
  reposoPct: number | null;
};

export type Persona = Cuenta & {
  id: string;
  nombre: string;
  reposoTotalMin: number;
  reposoUsadoMin: number;
  servicios: Array<{ nombre: string; count: number }>;
  anterior: Cuenta | null;
  /** Por que ha cambiado lo que genera, si ha cambiado lo bastante para decirlo. */
  motivo: string | null;
};

/** Por debajo de una hora fichada, el euro por hora sale de un fichaje de prueba, no del trabajo. */
const HORAS_MINIMAS = 1;
/** Un cambio de menos del 3 % no tiene un porque que merezca una frase. */
const CAMBIO_MINIMO_PCT = 3;

export function cuentaDe(f: FilaRanking): Cuenta {
  const propinasCents = f.propinas_cents ?? 0;
  const ingresosCents = f.ingresos_cents - propinasCents;
  const cobros = f.cobros_count ?? 0;
  return {
    ingresosCents,
    propinasCents,
    citas: f.citas_completadas,
    cobros,
    horas: f.horas,
    ticketCents: cobros > 0 ? Math.round(ingresosCents / cobros) : null,
    euroHoraCents: f.horas >= HORAS_MINIMAS ? Math.round(ingresosCents / f.horas) : null,
    reposoPct: f.reposo_total_min > 0 ? Math.min(100, (f.reposo_usado_min / f.reposo_total_min) * 100) : null,
  };
}

const tieneDatos = (c: Cuenta) => c.ingresosCents > 0 || c.citas > 0 || c.horas > 0;

/** Variacion en %. Sin base no hay variacion: de 0 a algo no es "infinito por ciento". */
export function variacionPct(actual: number, anterior: number | null | undefined): number | null {
  if (!anterior || anterior <= 0) return null;
  return ((actual - anterior) / anterior) * 100;
}

/**
 * Lo generado es cobros por ticket. Se mira cual de los dos explica mas el cambio, para poder decir
 * "sube por 8 cobros mas" en vez de solo "sube".
 */
export function motivoCambio(actual: Cuenta, anterior: Cuenta | null): string | null {
  if (!anterior || anterior.cobros === 0 || actual.cobros === 0) return null;
  const cambio = variacionPct(actual.ingresosCents, anterior.ingresosCents);
  if (cambio === null || Math.abs(cambio) < CAMBIO_MINIMO_PCT) return null;
  const ticketActual = actual.ticketCents ?? 0;
  const ticketAnterior = anterior.ticketCents ?? 0;
  const diferenciaCobros = actual.cobros - anterior.cobros;
  const porCobros = diferenciaCobros * ticketAnterior;
  const porTicket = (ticketActual - ticketAnterior) * actual.cobros;
  const verbo = cambio > 0 ? 'Sube' : 'Baja';
  if (Math.abs(porCobros) >= Math.abs(porTicket) && diferenciaCobros !== 0) {
    return `${verbo} por ${contar(Math.abs(diferenciaCobros), 'cobro')} ${diferenciaCobros > 0 ? 'más' : 'menos'}.`;
  }
  const euros = (c: number) => formatEUR(c, { decimales: 'auto' });
  return `${verbo} por el ticket: ${euros(ticketActual)} frente a ${euros(ticketAnterior)}.`;
}

/** Cruza los dos periodos. Quien no tiene nada no entra: no es el ultimo, es que no hay datos. */
export function cruzarPeriodos(actual: FilaRanking[], anterior: FilaRanking[]): { personas: Persona[]; sinActividad: number } {
  const previas = new Map(anterior.map((f) => [f.id, cuentaDe(f)]));
  const personas: Persona[] = [];
  let sinActividad = 0;
  for (const f of actual) {
    const cuenta = cuentaDe(f);
    if (!tieneDatos(cuenta)) { sinActividad += 1; continue; }
    const previa = previas.get(f.id) ?? null;
    personas.push({
      ...cuenta,
      id: f.id,
      nombre: f.nombre,
      reposoTotalMin: f.reposo_total_min,
      reposoUsadoMin: Math.min(f.reposo_usado_min, f.reposo_total_min),
      servicios: f.servicios_top ?? [],
      anterior: previa,
      motivo: motivoCambio(cuenta, previa),
    });
  }
  return { personas, sinActividad };
}

/** Lo que se compara en cada orden. Null: esa persona no tiene ese dato. */
export function valorOrden(p: Cuenta, orden: Orden): number | null {
  if (orden === 'ingresos') return p.ingresosCents;
  if (orden === 'servicios') return p.citas;
  if (orden === 'horas') return p.horas > 0 ? p.horas : null;
  return p.reposoPct;
}

/** Quien no tiene el dato va al final, no arriba ni con un cero que no es verdad. */
export function ordenar<T extends Cuenta & { nombre: string }>(personas: T[], orden: Orden): T[] {
  return [...personas].sort((a, b) => {
    const va = valorOrden(a, orden);
    const vb = valorOrden(b, orden);
    if (va === null && vb === null) return a.nombre.localeCompare(b.nombre, 'es');
    if (va === null) return 1;
    if (vb === null) return -1;
    return vb - va || a.nombre.localeCompare(b.nombre, 'es');
  });
}

export function fmtHoras(horas: number): string {
  const minutos = Math.round(horas * 60);
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${formatNumero(h)} h` : `${formatNumero(h)} h ${m} min`;
}

/** "1.200 €", "38", "12 h 30 min" o "62 %": el numero grande de cada fila. */
export function textoOrden(p: Cuenta, orden: Orden): string {
  const v = valorOrden(p, orden);
  if (v === null) return '—';
  if (orden === 'ingresos') return formatEUR(v, { decimales: 'nunca' });
  if (orden === 'servicios') return contar(v, 'cita');
  if (orden === 'horas') return fmtHoras(v);
  return formatPct(v);
}

/** "38 citas · ticket 32 € · 45 €/h": solo lo que se ha podido calcular. */
export function detalleFila(p: Cuenta): string {
  const partes = [contar(p.citas, 'cita')];
  if (p.ticketCents !== null) partes.push(`ticket ${formatEUR(p.ticketCents, { decimales: 'nunca' })}`);
  if (p.euroHoraCents !== null) partes.push(`${formatEUR(p.euroHoraCents, { decimales: 'nunca' })}/h`);
  return partes.join(' · ');
}

// ---------------------------------------------------------------------------
// La lectura de arriba
// ---------------------------------------------------------------------------
export type Lectura = { titular: string; detalle: string | null };

const media = (lista: number[]) => (lista.length ? lista.reduce((s, n) => s + n, 0) / lista.length : 0);

export function leerEquipo(personas: Persona[], periodo: Periodo, ahora: Date = new Date()): Lectura | null {
  const total = personas.reduce((s, p) => s + p.ingresosCents, 0);
  if (total <= 0) return null;

  const previo = personas.reduce((s, p) => s + (p.anterior?.ingresosCents ?? 0), 0);
  const cambio = variacionPct(total, previo);
  const importe = formatEUR(total, { decimales: 'nunca' });
  const prefijo = NOMBRE_PERIODO[periodo];
  let titular = `${prefijo} el equipo lleva ${importe}.`;
  if (cambio !== null) {
    titular = Math.round(cambio) === 0
      ? `${prefijo} el equipo lleva ${importe}, igual ${contraQue(periodo, ahora)}.`
      : `${prefijo} el equipo lleva ${importe}, un ${formatPct(Math.abs(cambio))} ${cambio > 0 ? 'más' : 'menos'} ${contraQue(periodo, ahora)}.`;
  }

  if (personas.length < 2) return { titular, detalle: personas[0]?.motivo ?? null };

  const primero = ordenar(personas, 'ingresos')[0];
  const importePrimero = formatEUR(primero.ingresosCents, { decimales: 'nunca' });
  const tickets = personas.flatMap((p) => (p.ticketCents === null ? [] : [p.ticketCents]));
  const mediaTicket = media(tickets);
  let porQue = `con ${contar(primero.citas, 'cita')}`;
  if (primero.ticketCents !== null && mediaTicket > 0 && primero.ticketCents >= mediaTicket * 1.1) {
    porQue = `por el ticket: ${formatEUR(primero.ticketCents, { decimales: 'nunca' })} frente a ${formatEUR(mediaTicket, { decimales: 'nunca' })} de media`;
  }
  const frases = [`${primero.nombre} va delante con ${importePrimero}, ${porQue}.`];

  // Por hora solo si se puede comparar a dos personas: con una sola no es una lectura.
  const porHora = personas.filter((p) => p.euroHoraCents !== null);
  if (porHora.length >= 2) {
    const mejor = [...porHora].sort((a, b) => (b.euroHoraCents ?? 0) - (a.euroHoraCents ?? 0))[0];
    if (mejor.id !== primero.id) {
      frases.push(`Por hora fichada rinde más ${mejor.nombre}: ${formatEUR(mejor.euroHoraCents, { decimales: 'nunca' })}.`);
    }
  }
  return { titular, detalle: frases.join(' ') };
}

export const sinActividadTexto = (n: number, periodo: Periodo) =>
  `${contar(n, 'persona')} sin actividad ${PERIODO_MINUSCULA[periodo]}.`;

// ---------------------------------------------------------------------------
// La grafica: lo acumulado, que acaba en la misma cifra que la frase de arriba
// ---------------------------------------------------------------------------
export type CobroSerie = { cobrado_at: string; total_cents: number; propina_cents?: number | null };
export type PuntoSerie = { eje: string; titulo: string; valor: number | null; referencia: number | null };

const FECHA_LARGA = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
const LETRA_DIA = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];

function acumularPorDia(cobros: CobroSerie[], desde: Date, dias: number): number[] {
  const porDia = new Array<number>(dias).fill(0);
  for (const c of cobros) {
    const i = diasEntre(desde, new Date(c.cobrado_at));
    if (i >= 0 && i < dias) porDia[i] += c.total_cents - (c.propina_cents ?? 0);
  }
  let suma = 0;
  return porDia.map((v) => { suma += v; return suma / 100; });
}

/**
 * Un punto por dia del periodo. El futuro va en null para que la linea se corte en hoy; la
 * referencia sigue hasta donde llego el periodo anterior, que es lo que dice hacia donde se va.
 */
export function serieAcumulada(cobros: CobroSerie[], rangos: Rangos, periodo: Periodo, ahora: Date = new Date()): PuntoSerie[] {
  if (periodo === 'hoy') return [];
  const { actual, anteriorCompleto } = rangos;
  const dias = periodo === 'semana'
    ? 7
    : new Date(actual.desde.getFullYear(), actual.desde.getMonth() + 1, 0).getDate();
  const diasAnterior = diasEntre(anteriorCompleto.desde, anteriorCompleto.hasta);
  const hoy = diasEntre(actual.desde, ahora);

  const estos = cobros.filter((c) => new Date(c.cobrado_at).getTime() >= actual.desde.getTime());
  const aquellos = cobros.filter((c) => new Date(c.cobrado_at).getTime() < actual.desde.getTime());
  const acumulado = acumularPorDia(estos, actual.desde, dias);
  const referencia = acumularPorDia(aquellos, anteriorCompleto.desde, diasAnterior);

  return acumulado.map((valor, i) => {
    const fecha = new Date(actual.desde.getFullYear(), actual.desde.getMonth(), actual.desde.getDate() + i);
    const dia = fecha.getDate();
    // En un mes, una marca por semana: treinta numeros en el eje no se leen en un movil.
    const eje = periodo === 'semana' ? LETRA_DIA[fecha.getDay()] : (dia === 1 || dia % 7 === 1 ? String(dia) : '');
    return {
      eje,
      titulo: FECHA_LARGA.format(fecha),
      valor: i <= hoy ? valor : null,
      referencia: i < referencia.length ? referencia[i] : null,
    };
  });
}

// ---------------------------------------------------------------------------
// Objetivos
// ---------------------------------------------------------------------------
export const METRICA_NOMBRE: Record<Metrica, string> = {
  ingresos: 'Dinero generado',
  servicios: 'Servicios completados',
  horas: 'Horas trabajadas',
  productivo: 'Reposo aprovechado',
};

export const METRICA_UNIDAD: Record<Metrica, string> = { ingresos: '€', servicios: 'servicios', horas: 'horas', productivo: '%' };

export function fmtMetrica(m: Metrica, v: number): string {
  if (m === 'ingresos') return formatEuros(v, { decimales: 'nunca' });
  if (m === 'horas') return `${formatNumero(v, 1)} h`;
  if (m === 'productivo') return formatPct(v);
  return formatNumero(v);
}

/** Admite coma o punto. Devuelve null si no es un numero mayor que cero. */
export function leerObjetivo(texto: string): number | null {
  const n = Number(texto.trim().replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export const progresoObjetivo = (actual: number, objetivo: number) =>
  (objetivo > 0 ? Math.min(100, (actual / objetivo) * 100) : 0);
