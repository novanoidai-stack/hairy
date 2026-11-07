// Comisiones del equipo: lo que rodea a la cifra, nunca la cifra.
//
// Lo que se debe y se liquida sale de una sola formula, en la base de datos
// (calcular_comisiones_periodo). Aqui no se calcula ninguna comision que se vaya a pagar: esto cruza
// lo devengado con lo liquidado, dice de donde sale cada porcentaje y parte los periodos. El "que
// pasa si" usa motor.js porque es una simulacion, y parte de la base que da la propia RPC.
import { calcularComisiones } from './motor.js';

export type TipoPeriodo = 'mensual' | 'quincenal' | 'semanal';

export type AjustesComision = {
  /** El % de Ajustes para quien no tiene el suyo. null si el salon no ha puesto ninguno. */
  pctSalon: number | null;
  periodo: TipoPeriodo;
};

/** negocio_config.config a lo que hace falta para explicar la cifra y elegir el periodo. */
export function leerAjustes(config: Record<string, unknown> | null | undefined): AjustesComision {
  const c = config ?? {};
  const pct = c.comisionBase;
  const periodo = c.comisionPeriodo;
  return {
    pctSalon: typeof pct === 'number' && Number.isFinite(pct) ? pct : null,
    periodo: periodo === 'quincenal' || periodo === 'semanal' ? periodo : 'mensual',
  };
}

export type FichaComision = {
  id: string;
  nombre: string;
  activo: boolean;
  comision_pct: number | null;
  tipo_relacion?: string | null;
  foto_perfil?: string | null;
};

/** Lo que devuelve calcular_comisiones_periodo en `resultado`. */
export type CalculoComision = {
  base_cents: number;
  porcentaje_aplicado: number;
  comision_cents: number;
  comision_base: string;
  incluir_addons: boolean;
  incluir_propinas: boolean;
  iva_pct: number;
  ventas_cents: number;
  propinas_cents: number;
  suplementos_cents: number;
  num_cobros: number;
};

export type OrigenPct = 'ficha' | 'salon' | 'defecto';

export type LineaEquipo = {
  fichaId: string;
  nombre: string;
  foto: string | null;
  activo: boolean;
  autonomo: boolean;
  origenPct: OrigenPct;
  /** null: el servidor no lo ha dado. Se enseña como no disponible, nunca se inventa. */
  calculo: CalculoComision | null;
  error: string | null;
};

export const origenPct = (ficha: Pick<FichaComision, 'comision_pct'>, ajustes: AjustesComision): OrigenPct =>
  (typeof ficha.comision_pct === 'number' ? 'ficha' : ajustes.pctSalon !== null ? 'salon' : 'defecto');

/**
 * Quien sale en la lista. Una ficha dada de baja sale si tiene cobros en el periodo: se fue, pero se
 * le debe lo que hizo. Ordena de quien mas genera a quien menos, y lo no disponible al final.
 */
export function ordenarLineas(lineas: LineaEquipo[]): LineaEquipo[] {
  return lineas
    .filter((l) => l.activo || (l.calculo?.num_cobros ?? 0) > 0)
    .sort((a, b) => (b.calculo?.comision_cents ?? -1) - (a.calculo?.comision_cents ?? -1)
      || (b.calculo?.base_cents ?? -1) - (a.calculo?.base_cents ?? -1)
      || a.nombre.localeCompare(b.nombre, 'es'));
}

export type Tramo = { desde: number; hasta: number | null; porcentaje: number };

export type Escenario =
  | { modelo: 'configurado' }
  | { modelo: 'plano'; pct: number }
  | { modelo: 'tramos'; tramos: Tramo[] };

export type ResultadoEscenario = ReturnType<typeof calcularComisiones>;

/**
 * El "que pasa si". Parte de la base de la RPC, que ya viene sin IVA y con lo que el salon comisiona,
 * asi que el motor no la toca. Una linea por persona con dato y en el mismo orden; detras, lo que es
 * del salon y no comisiona, para que cuente en el margen.
 *
 * El aviso de salario minimo se apaga a proposito: lo compara con el bruto del trabajador, y la app
 * no guarda el sueldo fijo, asi que saltaria siempre y para todos. Se dice una vez en "como se
 * calcula". Por lo mismo, "te cuesta" es el coste de la comision, no el de la persona.
 */
export function simularEscenario(
  lineas: LineaEquipo[],
  escenario: Escenario,
  { gastosCents = 0, noComisionableCents = 0 }: { gastosCents?: number; noComisionableCents?: number } = {},
): ResultadoEscenario {
  const conDato = lineas.filter((l) => l.calculo);
  const entrada: Array<Record<string, unknown>> = conDato.map((l) => ({
    nombre: l.nombre,
    facturacion: (l.calculo as CalculoComision).base_cents / 100,
    porcentaje: escenario.modelo === 'plano' ? escenario.pct : (l.calculo as CalculoComision).porcentaje_aplicado,
    sinCuotaPatronal: l.autonomo,
  }));
  if (noComisionableCents > 0) {
    entrada.push({ nombre: 'Sin asignar', facturacion: noComisionableCents / 100, sinComision: true });
  }
  return calcularComisiones(entrada as never, {
    modelo: escenario.modelo === 'tramos' ? 'tramos' : 'plano',
    tramos: escenario.modelo === 'tramos' ? escenario.tramos : undefined,
    ivaIncluido: false,
    calcularCosteEmpresa: true,
    salarioMinimoMensual: 0,
    gastosFijosSalon: gastosCents / 100,
  });
}

/** Lo que cambia entre lo que tiene el salon y lo simulado. */
export function compararEscenarios(actual: ResultadoEscenario, simulado: ResultadoEscenario) {
  const a = actual.totales;
  const b = simulado.totales;
  const coste = b.costeEmpresa - a.costeEmpresa;
  return {
    comision: b.comisiones - a.comisiones,
    coste,
    margen: b.margenSalon - a.margenSalon,
    puntosMargen: b.margenPct - a.margenPct,
    margenActualPct: a.margenPct,
    margenSimuladoPct: b.margenPct,
    /** Menos de un euro no merece una frase. */
    igual: Math.abs(coste) < 1,
  };
}

// ---------------------------------------------------------------------------
// Periodos de cierre
// ---------------------------------------------------------------------------
export type PeriodoComision = { tipo: TipoPeriodo | 'libre'; desde: Date; hasta: Date };

const inicioDia = (y: number, m: number, d: number) => new Date(y, m, d, 0, 0, 0, 0);
const finDia = (y: number, m: number, d: number) => new Date(y, m, d, 23, 59, 59, 999);
const ultimoDia = (y: number, m: number) => new Date(y, m + 1, 0).getDate();

/** El periodo que contiene `ref`, como el salon cierra sus comisiones. */
export function periodoDe(ref: Date, tipo: TipoPeriodo): PeriodoComision {
  const y = ref.getFullYear();
  const m = ref.getMonth();
  const d = ref.getDate();
  if (tipo === 'semanal') {
    const desdeLunes = (ref.getDay() + 6) % 7;
    return { tipo, desde: inicioDia(y, m, d - desdeLunes), hasta: finDia(y, m, d - desdeLunes + 6) };
  }
  if (tipo === 'quincenal') {
    return d <= 15
      ? { tipo, desde: inicioDia(y, m, 1), hasta: finDia(y, m, 15) }
      : { tipo, desde: inicioDia(y, m, 16), hasta: finDia(y, m, ultimoDia(y, m)) };
  }
  return { tipo, desde: inicioDia(y, m, 1), hasta: finDia(y, m, ultimoDia(y, m)) };
}

/** El periodo anterior o el siguiente. Un dia antes del inicio siempre cae en el anterior. */
export function periodoVecino(p: PeriodoComision, salto: -1 | 1): PeriodoComision {
  const tipo = p.tipo === 'libre' ? 'mensual' : p.tipo;
  const ref = salto < 0
    ? new Date(p.desde.getFullYear(), p.desde.getMonth(), p.desde.getDate() - 1)
    : new Date(p.hasta.getFullYear(), p.hasta.getMonth(), p.hasta.getDate() + 1);
  return periodoDe(ref, tipo);
}

/** La formula cuenta [desde, hasta): el fin que se le pasa es el primer instante del dia siguiente. */
export const finExclusivo = (p: PeriodoComision) => new Date(p.hasta.getTime() + 1);

/** Aun no ha terminado: lo de arriba es lo generado hasta hoy, no lo que se debe al cerrar. */
export const periodoEnCurso = (p: PeriodoComision, ahora: Date = new Date()) => ahora.getTime() <= p.hasta.getTime();

const MES = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' });
const DIA_MES = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long' });

export function etiquetaPeriodo(p: PeriodoComision): string {
  if (p.tipo === 'libre') return `${DIA_MES.format(p.desde)} – ${DIA_MES.format(p.hasta)}`;
  if (p.tipo === 'mensual') {
    const s = MES.format(p.desde);
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  const mismoMes = p.desde.getMonth() === p.hasta.getMonth() && p.desde.getFullYear() === p.hasta.getFullYear();
  return mismoMes
    ? `${p.desde.getDate()}–${DIA_MES.format(p.hasta)}`
    : `${DIA_MES.format(p.desde)} – ${DIA_MES.format(p.hasta)}`;
}

// ---------------------------------------------------------------------------
// Lo devengado contra lo liquidado
// ---------------------------------------------------------------------------
export type EstadoLiquidacion = 'pendiente' | 'pagada' | 'anulada';

export type Liquidacion = {
  id: string;
  /** Cuenta de acceso, si la tiene: casi nadie en un salon con acceso compartido. */
  profesional_id: string | null;
  /** Lo que identifica a la persona. Las liquidaciones antiguas se rellenaron con la migracion. */
  ficha_id?: string | null;
  profesional_nombre: string | null;
  periodo_inicio: string;
  periodo_fin: string;
  base_calculo_cents: number;
  porcentaje_aplicado: number;
  importe_comision_cents: number;
  estado: EstadoLiquidacion;
  created_at: string;
  pagada_en?: string | null;
  detalles?: Record<string, unknown> | null;
};

export const deLaPersona = (l: Liquidacion, fichaId: string) => l.ficha_id === fichaId;

// Las antiguas cierran a las 23:59:59,999 y las nuevas a las 00:00 siguientes: las dos valen.
export const dentroDelPeriodo = (l: Liquidacion, p: PeriodoComision) =>
  new Date(l.periodo_inicio).getTime() >= p.desde.getTime() && new Date(l.periodo_fin).getTime() <= finExclusivo(p).getTime();

export type SituacionPersona = {
  /**
   * sin_cerrar: hay comision y nadie la ha liquidado. cerrada: liquidada, por pagar. pagada: pagada.
   * nada: no hay comision. La diferencia dice si desde que se cerro han entrado o salido cobros.
   */
  estado: 'nada' | 'sin_cerrar' | 'cerrada' | 'pagada';
  devengadoCents: number;
  liquidadoCents: number;
  pagadoCents: number;
  /** Lo que falta por pagar. Nunca negativo: si se pago de mas no se debe nada, y se ve en diferencia. */
  pendienteCents: number;
  diferenciaCents: number;
  liquidaciones: Liquidacion[];
};

/** Un centimo de redondeo entre lo congelado y lo de hoy no es una diferencia que haya que explicar. */
const TOLERANCIA_CENTS = 1;

export function situacionDe(devengadoCents: number, liquidaciones: Liquidacion[]): SituacionPersona {
  const vivas = liquidaciones.filter((l) => l.estado !== 'anulada');
  const liquidadoCents = vivas.reduce((s, l) => s + l.importe_comision_cents, 0);
  const pagadoCents = vivas.filter((l) => l.estado === 'pagada').reduce((s, l) => s + l.importe_comision_cents, 0);
  const referencia = vivas.length ? liquidadoCents : devengadoCents;
  const diferencia = vivas.length ? devengadoCents - liquidadoCents : 0;
  const pendienteCents = Math.max(0, referencia - pagadoCents);
  const hayPendientes = vivas.some((l) => l.estado === 'pendiente');
  const estado = vivas.length === 0
    ? (devengadoCents > 0 ? 'sin_cerrar' : 'nada')
    : hayPendientes ? 'cerrada' : 'pagada';
  return {
    estado,
    devengadoCents,
    liquidadoCents,
    pagadoCents,
    pendienteCents,
    diferenciaCents: Math.abs(diferencia) <= TOLERANCIA_CENTS ? 0 : diferencia,
    liquidaciones: vivas,
  };
}

// ---------------------------------------------------------------------------
// CSV. Punto y coma y coma decimal: es lo que abre Excel en castellano sin preguntar.
// ---------------------------------------------------------------------------
const DECIMAL = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });
export const importeCsv = (cents: number) => DECIMAL.format(cents / 100);

export function textoCsv(cabeceras: string[], filas: Array<Array<string | number>>): string {
  const celda = (v: string | number) => {
    const s = String(v);
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return `﻿${[cabeceras, ...filas].map((f) => f.map(celda).join(';')).join('\n')}`;
}
