// La lectura del negocio: que ha pasado, por que y que hacer. Sale de aqui y no de la pantalla para
// poder probarla: un numero de Informes mal calculado es peor que no enseñarlo.
//
// Reglas:
//   - Ingresos = cobros sin propina (lib/metricasNegocio). Nunca precio de catalogo.
//   - Se compara lo comparable: un mes en curso va contra el mismo tramo del mes anterior, no contra
//     el mes entero. Comparar el dia 6 con un mes completo hacia que todo pareciera una caida.
//   - Si no hay base para comparar no se inventa un porcentaje: se devuelve null.
//   - Lo perdido por ausencias se valora a precio de catalogo y se llama "se ha dejado de ingresar".
import { esActiva, esCancelada, esNoShow } from '../citasMetrics';
import type { ConRegalo } from '../caja/resumenDia';
import { ingresosRealesCents, numCobros, propinasCents } from '../metricasNegocio';
import { voz } from '../negocio/voz';
import { local } from '../negocio/local';

export type TipoPeriodo = 'semana' | 'mes' | 'trimestre' | 'anio' | 'rango';
export type Rango = { desde: Date; hasta: Date };

export type Periodos = {
  tipo: TipoPeriodo;
  /** El periodo entero, aunque no haya terminado. */
  completo: Rango;
  /** Lo que ya ha pasado: es lo que se mide. */
  visto: Rango;
  /** El tramo equivalente del periodo anterior. */
  anterior: Rango;
  /** El periodo anterior entero, para dibujar la referencia. */
  anteriorCompleto: Rango;
  enCurso: boolean;
};

const inicioDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const finDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
const masDias = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
const lunes = (d: Date) => masDias(inicioDia(d), -((d.getDay() + 6) % 7));

function rangoDe(tipo: Exclude<TipoPeriodo, 'rango'>, pasos: number, ahora: Date): Rango {
  const y = ahora.getFullYear();
  const m = ahora.getMonth();
  if (tipo === 'semana') {
    const desde = masDias(lunes(ahora), pasos * 7);
    return { desde, hasta: finDia(masDias(desde, 6)) };
  }
  if (tipo === 'mes') return { desde: new Date(y, m + pasos, 1), hasta: finDia(new Date(y, m + pasos + 1, 0)) };
  if (tipo === 'trimestre') {
    const q = Math.floor(m / 3) * 3 + pasos * 3;
    return { desde: new Date(y, q, 1), hasta: finDia(new Date(y, q + 3, 0)) };
  }
  return { desde: new Date(y + pasos, 0, 1), hasta: finDia(new Date(y + pasos, 11, 31)) };
}

/** `pasos` 0 es el periodo actual y -1 el anterior. */
export function periodoDe(tipo: TipoPeriodo, pasos: number, ahora: Date, medida?: Rango): Periodos {
  let completo: Rango;
  let anteriorCompleto: Rango;
  if (tipo === 'rango') {
    completo = medida ?? { desde: inicioDia(ahora), hasta: finDia(ahora) };
    const dias = Math.round((inicioDia(completo.hasta).getTime() - inicioDia(completo.desde).getTime()) / 86400000) + 1;
    anteriorCompleto = { desde: masDias(inicioDia(completo.desde), -dias), hasta: finDia(masDias(inicioDia(completo.desde), -1)) };
  } else {
    completo = rangoDe(tipo, pasos, ahora);
    anteriorCompleto = rangoDe(tipo, pasos - 1, ahora);
  }
  const enCurso = completo.hasta.getTime() > ahora.getTime();
  const visto = { desde: completo.desde, hasta: enCurso ? ahora : completo.hasta };
  // Mismo tiempo transcurrido desde el inicio del periodo anterior.
  const transcurrido = visto.hasta.getTime() - completo.desde.getTime();
  const finComparable = new Date(Math.min(anteriorCompleto.desde.getTime() + transcurrido, anteriorCompleto.hasta.getTime()));
  return {
    tipo, completo, visto, anteriorCompleto, enCurso,
    anterior: { desde: anteriorCompleto.desde, hasta: enCurso ? finComparable : anteriorCompleto.hasta },
  };
}

export type CobroInforme = ConRegalo & {
  id?: string;
  cobrado_at?: string | null;
  total_cents?: number | null;
  propina_cents?: number | null;
  descuento_cents?: number | null;
  efectivo_cents?: number | null;
  datafono_cents?: number | null;
  online_cents?: number | null;
  bizum_cents?: number | null;
  metodo?: string | null;
  estado?: string | null;
  profesional_id?: string | null;
  cliente_id?: string | null;
  cita_id?: string | null;
};

export type CitaInforme = {
  id: string;
  inicio: string;
  fin: string;
  fin_activa?: string | null;
  fin_espera?: string | null;
  estado?: string | null;
  profesional_id?: string | null;
  servicio_id?: string | null;
  cliente_id?: string | null;
  cobrada?: boolean | null;
  canal?: string | null;
  created_at?: string | null;
  cancelado_por?: string | null;
  motivo_cancelacion?: string | null;
};

/** Marca como cobradas las citas que tienen un cobro en el libro, diga lo que diga citas.cobrada. */
export function conCobroDelLibro<C extends { id: string; cobrada?: boolean | null }>(citas: C[], cobros: CobroInforme[]): C[] {
  const conCobro = new Set(cobros.map((c) => c.cita_id).filter(Boolean));
  return citas.map((c) => (c.cobrada || !conCobro.has(c.id) ? c : { ...c, cobrada: true }));
}

export type Medidas = {
  ingresosCents: number;
  propinasCents: number;
  descuentosCents: number;
  cobros: number;
  ticketMedioCents: number | null;
  citasHechas: number;
  ausencias: number;
  canceladas: number;
  /** Ausencias sobre las citas que debian ocurrir. Las canceladas avisaron: no cuentan. */
  tasaAusenciaPct: number | null;
  perdidoAusenciasCents: number;
  clientas: number;
  sinCobrar: number;
  sinCobrarCents: number;
};

const dentro = (iso: string | null | undefined, r: Rango) => {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  return t >= r.desde.getTime() && t <= r.hasta.getTime();
};

export function medir(r: Rango, cobros: CobroInforme[], citas: CitaInforme[], precioCents: (servicioId?: string | null) => number): Medidas {
  const rango = { desde: r.desde, hasta: r.hasta };
  const delRango = citas.filter((c) => dentro(c.inicio, r));
  const hechas = delRango.filter(esActiva);
  const ausencias = delRango.filter(esNoShow);
  const cobrosRango = cobros.filter((c) => dentro(c.cobrado_at, r));
  const ingresosCents = ingresosRealesCents(cobros, rango);
  const n = numCobros(cobros, rango);
  const debian = hechas.length + ausencias.length;
  const sinCobrar = delRango.filter((c) => c.estado === 'completada' && !c.cobrada);
  return {
    ingresosCents,
    propinasCents: propinasCents(cobros, rango),
    descuentosCents: cobrosRango.reduce((s, c) => s + (c.descuento_cents ?? 0), 0),
    cobros: n,
    ticketMedioCents: n > 0 ? Math.round(ingresosCents / n) : null,
    citasHechas: hechas.length,
    ausencias: ausencias.length,
    canceladas: delRango.filter(esCancelada).length,
    tasaAusenciaPct: debian > 0 ? (ausencias.length / debian) * 100 : null,
    perdidoAusenciasCents: ausencias.reduce((s, c) => s + precioCents(c.servicio_id), 0),
    clientas: new Set(hechas.map((c) => c.cliente_id).filter(Boolean)).size,
    sinCobrar: sinCobrar.length,
    sinCobrarCents: sinCobrar.reduce((s, c) => s + precioCents(c.servicio_id), 0),
  };
}

/** Variacion en porcentaje; null si no hay base con la que comparar. */
export function variacion(actual: number | null, anterior: number | null): number | null {
  if (actual == null || anterior == null || anterior <= 0) return null;
  return ((actual - anterior) / anterior) * 100;
}

export type PuntoAcumulado = { indice: number; desde: Date; valor: number | null; referencia: number | null };

const diasEntre = (a: Date, b: Date) =>
  Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);

function cuboDe(p: Periodos, inicio: Date, fecha: Date): number {
  if (p.tipo === 'anio') return (fecha.getFullYear() - inicio.getFullYear()) * 12 + fecha.getMonth() - inicio.getMonth();
  if (p.tipo === 'trimestre') return Math.floor(diasEntre(inicio, fecha) / 7);
  return diasEntre(inicio, fecha);
}

/**
 * Ingresos acumulados, cubo a cubo, frente al periodo anterior. Acumulado y no diario: una linea
 * diaria de un salon es una sierra que no dice nada, y la pregunta del dueno es si va por delante.
 * Lo que aun no ha pasado va en null para que la linea se corte en hoy.
 */
export function serieAcumulada(p: Periodos, cobros: CobroInforme[]): PuntoAcumulado[] {
  const total = cuboDe(p, p.completo.desde, p.completo.hasta) + 1;
  const actual = new Array<number>(total).fill(0);
  const previo = new Array<number>(total).fill(0);
  for (const c of cobros) {
    if (!c.cobrado_at) continue;
    if (c.estado && c.estado !== 'completado') continue;
    const fecha = new Date(c.cobrado_at);
    const neto = (c.total_cents ?? 0) - (c.propina_cents ?? 0);
    if (dentro(c.cobrado_at, p.visto)) {
      const i = cuboDe(p, p.completo.desde, fecha);
      if (i >= 0 && i < total) actual[i] += neto;
    } else if (dentro(c.cobrado_at, p.anteriorCompleto)) {
      const i = cuboDe(p, p.anteriorCompleto.desde, fecha);
      if (i >= 0 && i < total) previo[i] += neto;
    }
  }
  const ultimo = cuboDe(p, p.completo.desde, p.visto.hasta);
  const puntos: PuntoAcumulado[] = [];
  let sumaA = 0;
  let sumaP = 0;
  for (let i = 0; i < total; i += 1) {
    sumaA += actual[i];
    sumaP += previo[i];
    const desde = p.tipo === 'anio'
      ? new Date(p.completo.desde.getFullYear(), p.completo.desde.getMonth() + i, 1)
      : masDias(p.completo.desde, p.tipo === 'trimestre' ? i * 7 : i);
    puntos.push({ indice: i, desde, valor: i <= ultimo ? sumaA : null, referencia: sumaP });
  }
  return puntos;
}

export type Cambio = { id: string; actual: number; anterior: number; diferencia: number };

/** El que mas ha subido y el que mas ha bajado entre dos repartos. */
export function mayoresCambios(actual: Map<string, number>, anterior: Map<string, number>): { sube: Cambio | null; baja: Cambio | null } {
  const claves = new Set([...actual.keys(), ...anterior.keys()]);
  let sube: Cambio | null = null;
  let baja: Cambio | null = null;
  for (const id of claves) {
    const a = actual.get(id) ?? 0;
    const b = anterior.get(id) ?? 0;
    const diferencia = a - b;
    if (diferencia > 0 && (!sube || diferencia > sube.diferencia)) sube = { id, actual: a, anterior: b, diferencia };
    if (diferencia < 0 && (!baja || diferencia < baja.diferencia)) baja = { id, actual: a, anterior: b, diferencia };
  }
  return { sube, baja };
}

export type Motivos = {
  /** Lo que aporta tener mas o menos cobros, a ticket del periodo anterior. */
  porVolumenCents: number;
  /** Lo que aporta gastar mas o menos por cobro, con los cobros de ahora. */
  porTicketCents: number;
};

/** Parte la diferencia de ingresos en cuantas clientas y cuanto gastan: las dos suman la diferencia. */
export function descomponerIngresos(a: Medidas, b: Medidas): Motivos | null {
  if (b.ticketMedioCents == null || a.ticketMedioCents == null) return null;
  const porVolumenCents = (a.cobros - b.cobros) * b.ticketMedioCents;
  return { porVolumenCents, porTicketCents: (a.ingresosCents - b.ingresosCents) - porVolumenCents };
}

/** Reposo: del tiempo que un tinte esta actuando, cuanto se aprovecha para atender a otra clienta. */
export function reposoAprovechado(citas: CitaInforme[]): { totalMin: number; usadoMin: number; pct: number | null } {
  const porProf = new Map<string, CitaInforme[]>();
  for (const c of citas) {
    if (!esActiva(c) || !c.profesional_id) continue;
    const lista = porProf.get(c.profesional_id);
    if (lista) lista.push(c); else porProf.set(c.profesional_id, [c]);
  }
  const ms = (s: string) => new Date(s).getTime();
  let totalMin = 0;
  let usadoMin = 0;
  for (const lista of porProf.values()) {
    for (const c of lista) {
      if (!c.fin_activa || !c.fin_espera) continue;
      const ini = ms(c.fin_activa);
      const fin = ms(c.fin_espera);
      if (fin <= ini) continue;
      // Una cita metida en el reposo de otra no abre un reposo propio que contar dos veces.
      const anidada = lista.some((h) => h.id !== c.id && h.fin_activa && h.fin_espera
        && ms(c.inicio) >= ms(h.fin_activa) && ms(c.inicio) < ms(h.fin_espera));
      if (anidada) continue;
      const min = (fin - ini) / 60000;
      let solape = 0;
      for (const d of lista) {
        if (d.id === c.id) continue;
        solape += Math.max(0, Math.min(ms(d.fin), fin) - Math.max(ms(d.inicio), ini)) / 60000;
      }
      totalMin += min;
      usadoMin += Math.min(solape, min);
    }
  }
  return { totalMin, usadoMin, pct: totalMin > 0 ? (usadoMin / totalMin) * 100 : null };
}

/** Minutos medios libres entre dos citas seguidas de una persona. Se llamaba "espera" y no lo era. */
export function huecoMedioMin(citas: CitaInforme[]): number | null {
  const grupos = new Map<string, CitaInforme[]>();
  for (const c of citas) {
    if (!esActiva(c) || !c.profesional_id) continue;
    const d = new Date(c.inicio);
    const clave = `${c.profesional_id}|${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    const lista = grupos.get(clave);
    if (lista) lista.push(c); else grupos.set(clave, [c]);
  }
  const huecos: number[] = [];
  for (const lista of grupos.values()) {
    const orden = [...lista].sort((a, b) => a.inicio.localeCompare(b.inicio));
    for (let i = 1; i < orden.length; i += 1) {
      const min = (new Date(orden[i].inicio).getTime() - new Date(orden[i - 1].fin).getTime()) / 60000;
      if (min > 0 && min < 180) huecos.push(min);
    }
  }
  return huecos.length ? huecos.reduce((a, b) => a + b, 0) / huecos.length : null;
}

const ETIQUETA_CANAL: Record<string, string> = {
  manual: local('En el salón'),
  web: 'Portal de reservas',
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  agente_voz: 'Teléfono',
  asistente_ia: 'Asistente',
};

export const etiquetaCanal = (c?: string | null) => ETIQUETA_CANAL[c ?? ''] ?? 'Sin indicar';

/** Reservas que no ha tenido que apuntar nadie del salon. */
export function reservasSolas(citas: CitaInforme[]): { total: number; solas: number; porCanal: Map<string, number> } {
  const porCanal = new Map<string, number>();
  let solas = 0;
  const vivas = citas.filter((c) => esActiva(c) || esNoShow(c));
  for (const c of vivas) {
    const canal = c.canal ?? 'manual';
    porCanal.set(canal, (porCanal.get(canal) ?? 0) + 1);
    if (canal !== 'manual') solas += 1;
  }
  return { total: vivas.length, solas, porCanal };
}

export type VisitaClienta = { clienteId: string; fecha: Date };

export type ClientaEnRiesgo = { clienteId: string; visitas: number; cicloDias: number; diasSinVenir: number };

/**
 * Fieles que llevan bastante mas de lo suyo sin venir y sin cita futura. El ciclo es el de cada una:
 * a quien viene cada 6 semanas no le pasa nada a los 40 dias, a quien viene cada 3 si.
 * Pasados 180 dias se da por perdida: ya no es un aviso, es otra cosa.
 */
export function clientasEnRiesgo(visitas: VisitaClienta[], conCita: Set<string>, ahora: Date): ClientaEnRiesgo[] {
  const porClienta = new Map<string, Date[]>();
  for (const v of visitas) {
    const lista = porClienta.get(v.clienteId);
    if (lista) lista.push(v.fecha); else porClienta.set(v.clienteId, [v.fecha]);
  }
  const fuera: ClientaEnRiesgo[] = [];
  for (const [clienteId, fechas] of porClienta) {
    if (fechas.length < 3 || conCita.has(clienteId)) continue;
    const orden = [...fechas].sort((a, b) => a.getTime() - b.getTime());
    const gaps: number[] = [];
    for (let i = 1; i < orden.length; i += 1) {
      const d = (orden[i].getTime() - orden[i - 1].getTime()) / 86400000;
      if (d >= 1) gaps.push(d);
    }
    if (gaps.length < 2) continue;
    gaps.sort((a, b) => a - b);
    const cicloDias = Math.round(gaps[Math.floor(gaps.length / 2)]);
    const diasSinVenir = Math.floor((ahora.getTime() - orden[orden.length - 1].getTime()) / 86400000);
    if (diasSinVenir > cicloDias * 1.5 && diasSinVenir >= 21 && diasSinVenir <= 180) {
      fuera.push({ clienteId, visitas: orden.length, cicloDias, diasSinVenir });
    }
  }
  return fuera.sort((a, b) => b.visitas - a.visitas);
}

export type Accion = { id: string; titulo: string; detalle: string; etiqueta: string; destino: string };

export type DatosAcciones = {
  medidas: Medidas;
  gastosCents: number;
  enRiesgo: number;
  stockBajo: number;
  nuevas: number;
  pctVuelven: number | null;
  conSenales: boolean;
  textoEuros: (cents: number) => string;
};

/** Como mucho cuatro, y solo lo que tiene un sitio donde arreglarlo. */
export function accionesDelPeriodo(d: DatosAcciones): Accion[] {
  const a: Accion[] = [];
  const m = d.medidas;
  if (m.sinCobrar > 0) {
    a.push({
      id: 'sin-cobrar',
      titulo: `${m.sinCobrar === 1 ? 'Una cita hecha' : `${m.sinCobrar} citas hechas`} sin cobrar`,
      detalle: `Son unos ${d.textoEuros(m.sinCobrarCents)} a precio de catálogo.`,
      etiqueta: 'Ir a Caja',
      destino: '/(tabs)/caja',
    });
  }
  if (d.enRiesgo > 0) {
    a.push({
      id: 'riesgo',
      titulo: `${d.enRiesgo === 1 ? voz('Una clienta fiel lleva', 'Un cliente fiel lleva') : voz(`${d.enRiesgo} clientas fieles llevan`, `${d.enRiesgo} clientes fieles llevan`)} más de lo suyo sin venir`,
      detalle: voz('No tienen cita. Un mensaje a tiempo cuesta menos que una clienta nueva.', 'No tienen cita. Un mensaje a tiempo cuesta menos que un cliente nuevo.'),
      etiqueta: 'Escribirles',
      destino: '/(tabs)/campanas',
    });
  }
  if (m.ausencias >= 3 && (m.tasaAusenciaPct ?? 0) >= 8) {
    a.push({
      id: 'ausencias',
      titulo: `${m.ausencias} ausencias: se han dejado de ingresar ${d.textoEuros(m.perdidoAusenciasCents)}`,
      detalle: d.conSenales ? 'Por encima del 8 % compensa pedir señal en los servicios largos.' : 'Por encima del 8 % compensa reforzar el recordatorio.',
      etiqueta: 'Ver ajustes',
      destino: '/(tabs)/configuracion',
    });
  }
  if (d.nuevas >= 5 && d.pctVuelven != null && d.pctVuelven < 40) {
    a.push({
      id: 'vuelven',
      titulo: voz(`De cada 10 clientas nuevas vuelven ${Math.round(d.pctVuelven / 10)}`, `De cada 10 clientes nuevos vuelven ${Math.round(d.pctVuelven / 10)}`),
      detalle: 'Quien no vuelve una segunda vez casi nunca vuelve.',
      etiqueta: 'Crear campaña',
      destino: '/(tabs)/campanas',
    });
  }
  if (d.stockBajo > 0) {
    a.push({
      id: 'stock',
      titulo: `${d.stockBajo === 1 ? 'Un producto está' : `${d.stockBajo} productos están`} por debajo del mínimo`,
      detalle: 'Pídelos antes de que falten en una cita.',
      etiqueta: 'Ver stock',
      destino: '/(tabs)/inventario',
    });
  }
  if (d.gastosCents === 0 && m.ingresosCents > 0) {
    a.push({
      id: 'gastos',
      titulo: 'No hay gastos apuntados',
      detalle: 'Sin ellos no se puede saber cuánto has ganado.',
      etiqueta: 'Apuntar gastos',
      destino: '/(tabs)/caja?seccion=gastos',
    });
  }
  return a.slice(0, 4);
}
