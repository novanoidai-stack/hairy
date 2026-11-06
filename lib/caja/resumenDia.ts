// Lo que ha entrado hoy, por donde ha entrado. El reparto de Bizum sigue exactamente a cerrar_caja:
// un cobro por Bizum puede venir en bizum_cents o, los de antes, en online_cents con metodo='bizum'.
// Si aqui se contara distinto, el dia y el cierre no cuadrarian.
//
// total_cents es la venta entera, con la senal dentro: la senal va en online_cents y se pago otro
// dia. Por eso hay dos cifras. La venta es lo que cuenta para los ingresos; lo cobrado hoy es lo que
// ha entrado hoy de verdad. La senal no se resta dos veces: aqui solo se aparta del dia.

export type CobroDia = {
  total_cents?: number | null;
  propina_cents?: number | null;
  descuento_cents?: number | null;
  efectivo_cents?: number | null;
  datafono_cents?: number | null;
  online_cents?: number | null;
  bizum_cents?: number | null;
  metodo?: string | null;
  /** Senal pagada antes de hoy por esta cita, si la habia. La pone quien consulta. */
  senal_cents?: number | null;
};

export type ResumenDia = {
  /** Ingresos: la venta sin la propina, que no es del salon. */
  ingresosCents: number;
  /** Lo que ha entrado hoy, sin propina: la venta menos las senales de otros dias. */
  cobradoHoyCents: number;
  senalesCents: number;
  propinasCents: number;
  descuentosCents: number;
  efectivoCents: number;
  tarjetaCents: number;
  bizumCents: number;
  onlineCents: number;
  cobros: number;
};

const n = (v: number | null | undefined) => v ?? 0;

export function resumenDia(cobros: CobroDia[]): ResumenDia {
  const r: ResumenDia = {
    ingresosCents: 0, cobradoHoyCents: 0, senalesCents: 0, propinasCents: 0, descuentosCents: 0, efectivoCents: 0, tarjetaCents: 0, bizumCents: 0, onlineCents: 0, cobros: cobros.length,
  };
  for (const c of cobros) {
    r.ingresosCents += n(c.total_cents) - n(c.propina_cents);
    r.propinasCents += n(c.propina_cents);
    r.descuentosCents += n(c.descuento_cents);
    r.efectivoCents += n(c.efectivo_cents);
    r.tarjetaCents += n(c.datafono_cents);
    const senal = Math.min(n(c.senal_cents), n(c.online_cents));
    r.senalesCents += senal;
    const online = n(c.online_cents) - senal;
    if (n(c.bizum_cents) > 0) {
      r.bizumCents += n(c.bizum_cents);
      r.onlineCents += online;
    } else if (c.metodo === 'bizum') {
      r.bizumCents += online;
    } else {
      r.onlineCents += online;
    }
  }
  r.cobradoHoyCents = r.ingresosCents - r.senalesCents;
  return r;
}

/** Variacion en porcentaje. Null si no hay con que comparar: un cero no es una base. */
export function variacionPct(actual: number, anterior: number): number | null {
  if (anterior <= 0) return null;
  return ((actual - anterior) / anterior) * 100;
}

export const METODO_LABEL: Record<string, string> = {
  efectivo: 'Efectivo',
  datafono: 'Tarjeta',
  bizum: 'Bizum',
  mixto: 'Dividido',
  online: 'Online',
  bono: 'Bono',
  tarjeta_regalo: 'Tarjeta regalo',
};
