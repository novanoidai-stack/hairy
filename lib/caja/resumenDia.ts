// Lo que ha entrado hoy, por donde ha entrado. El reparto de Bizum sigue exactamente a cerrar_caja:
// un cobro por Bizum puede venir en bizum_cents o, los de antes, en online_cents con metodo='bizum'.
// Si aqui se contara distinto, el dia y el cierre no cuadrarian.

export type CobroDia = {
  total_cents?: number | null;
  propina_cents?: number | null;
  descuento_cents?: number | null;
  efectivo_cents?: number | null;
  datafono_cents?: number | null;
  online_cents?: number | null;
  bizum_cents?: number | null;
  metodo?: string | null;
};

export type ResumenDia = {
  /** Ingresos: lo cobrado sin la propina, que no es del salon. */
  ingresosCents: number;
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
    ingresosCents: 0, propinasCents: 0, descuentosCents: 0, efectivoCents: 0, tarjetaCents: 0, bizumCents: 0, onlineCents: 0, cobros: cobros.length,
  };
  for (const c of cobros) {
    r.ingresosCents += n(c.total_cents) - n(c.propina_cents);
    r.propinasCents += n(c.propina_cents);
    r.descuentosCents += n(c.descuento_cents);
    r.efectivoCents += n(c.efectivo_cents);
    r.tarjetaCents += n(c.datafono_cents);
    if (n(c.bizum_cents) > 0) {
      r.bizumCents += n(c.bizum_cents);
      r.onlineCents += n(c.online_cents);
    } else if (c.metodo === 'bizum') {
      r.bizumCents += n(c.online_cents);
    } else {
      r.onlineCents += n(c.online_cents);
    }
  }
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
