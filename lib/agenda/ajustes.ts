// Los ajustes del salon que mandan en la agenda. Viven en negocio_config.config, que
// es un blob que escribe el cliente: nada de lo que hay ahi se da por bueno. Una clave
// que falta o que no se entiende cae en su valor por defecto, y esos defectos son los
// del inventario de ajustes (docs/fase-b/inventario-ajustes.md).

export type Solapamiento = 'nunca' | 'reposo' | 'siempre';
export type VistaInicial = 'day' | 'week' | 'month';
/** 0 = domingo, 1 = lunes: el convenio de Date.getDay(). */
export type PrimerDia = 0 | 1;

export interface AjustesAgenda {
  vistaInicial: VistaInicial;
  primerDiaSemana: PrimerDia;
  mostrarFueraDeHorario: boolean;
  compactarVacias: boolean;
  /** Paso de la rejilla y del arrastre. */
  pasoMin: 15 | 30;
  solapamiento: Solapamiento;
  alertaReposo: boolean;
  alertaReposoUmbral: number;
  retrasoGraceMin: number;
  noShowGraceMin: number;
  contadorRetraso: boolean;
}

export const AJUSTES_POR_DEFECTO: AjustesAgenda = {
  vistaInicial: 'day',
  primerDiaSemana: 1,
  mostrarFueraDeHorario: false,
  compactarVacias: false,
  pasoMin: 15,
  solapamiento: 'siempre',
  alertaReposo: false,
  alertaReposoUmbral: 3,
  retrasoGraceMin: 10,
  noShowGraceMin: 15,
  contadorRetraso: true,
};

function booleano(v: unknown, defecto: boolean): boolean {
  if (v === true || v === 'true') return true;
  if (v === false || v === 'false') return false;
  return defecto;
}

function minutos(v: unknown, defecto: number): number {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : defecto;
}

/**
 * Mismo reparto que `reglas_reserva` en BD: 15 se queda en 15, y 30 y 60 pasan a 30.
 * La agenda y el portal tienen que ofrecer las mismas horas, y un portal que solo
 * ofrece horas en punto pierde reservas.
 */
export function pasoDeSlot(v: unknown): 15 | 30 {
  const texto = String(v ?? '');
  return texto === '30' || texto === '60' ? 30 : 15;
}

function vista(v: unknown): VistaInicial {
  switch (v) {
    case 'semana':
    case 'week':
      return 'week';
    case 'mes':
    case 'month':
      return 'month';
    default:
      return 'day';
  }
}

function primerDia(v: unknown): PrimerDia {
  return v === 'dom' || v === 'domingo' || v === 0 ? 0 : 1;
}

// Sin clave, `siempre`: el salon pidio poder forzar un solape con un aviso fuerte y
// quien nunca ha tocado el ajuste no puede perder esa opcion sin haberlo decidido.
function solapamiento(v: unknown): Solapamiento {
  return v === 'nunca' || v === 'reposo' ? v : 'siempre';
}

export function leerAjustesAgenda(cfg: Record<string, unknown> | null | undefined): AjustesAgenda {
  const c = cfg ?? {};
  const d = AJUSTES_POR_DEFECTO;
  return {
    vistaInicial: vista(c.defaultView),
    primerDiaSemana: primerDia(c.startOfWeek),
    mostrarFueraDeHorario: booleano(c.showOutsideHours, d.mostrarFueraDeHorario),
    compactarVacias: booleano(c.compactEmpty, d.compactarVacias),
    pasoMin: pasoDeSlot(c.slotInterval),
    solapamiento: solapamiento(c.solapamiento),
    alertaReposo: booleano(c.alertaReposo, d.alertaReposo),
    alertaReposoUmbral: Math.max(1, minutos(c.alertaReposoUmbral, d.alertaReposoUmbral)),
    retrasoGraceMin: minutos(c.retrasoGrace, d.retrasoGraceMin),
    noShowGraceMin: minutos(c.noShowGrace, d.noShowGraceMin),
    contadorRetraso: booleano(c.contadorRetraso, d.contadorRetraso),
  };
}

/** La vista que elige la persona en este dispositivo manda sobre la del salon. */
export function vistaAlAbrir(guardada: string | null | undefined, ajustes: AjustesAgenda): VistaInicial {
  return guardada === 'day' || guardada === 'week' || guardada === 'month' ? guardada : ajustes.vistaInicial;
}
