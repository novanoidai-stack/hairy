// Lo que ha entrado hoy, por donde ha entrado. El reparto sigue exactamente a cobrado_en_sesion, de donde lee el cierre
// de caja: si aqui se contara distinto, el dia y el cierre no cuadrarian.
//
// total_cents es la venta entera, con la senal dentro: la senal va en online_cents y se pago otro
// dia. Por eso hay dos cifras. La venta es lo que cuenta para los ingresos; lo cobrado hoy es lo que
// ha entrado hoy de verdad. La senal no se resta dos veces: aqui solo se aparta del dia. Con lo que
// paga una tarjeta regalo pasa igual: ese dinero entro el dia que se vendio.

/** Los movimientos de tarjetas regalo de un cobro: en negativo lo que pago una, en positivo la que se vendio. */
export type ConRegalo = { tarjetas_regalo_movimientos?: Array<{ importe_cents: number }> | null };

export type CobroDia = ConRegalo & {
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
  /** Lo que ha entrado hoy, sin propina: la venta menos las senales de otros dias y lo pagado con tarjetas regalo. */
  cobradoHoyCents: number;
  senalesCents: number;
  propinasCents: number;
  descuentosCents: number;
  efectivoCents: number;
  tarjetaCents: number;
  bizumCents: number;
  onlineCents: number;
  regaloCents: number;
  cobros: number;
};

const n = (v: number | null | undefined) => v ?? 0;

/** Lo que pago una tarjeta regalo. Un cobro no lo lleva en sus importes: esta en los movimientos de la tarjeta. */
export const regaloDe = (c: ConRegalo): number => (c.tarjetas_regalo_movimientos ?? []).reduce((s, m) => s + Math.max(0, -m.importe_cents), 0);

/** Este cobro es la venta de una tarjeta regalo. */
export const vendeRegalo = (c: ConRegalo): boolean => (c.tarjetas_regalo_movimientos ?? []).some((m) => m.importe_cents > 0);

/**
 * Lo que entro por cada forma de pago. El cobro apunta lo de la tarjeta regalo en la suya: se le resta, y si es un pago
 * dividido, al datafono. Un Bizum viene en bizum_cents o, los de antes, en online_cents. Es la regla de
 * cobrado_en_sesion, en la base de datos: si cambia una, cambia la otra.
 */
export function porFormaDePago(c: CobroDia): Pick<ResumenDia, 'efectivoCents' | 'tarjetaCents' | 'bizumCents' | 'onlineCents' | 'regaloCents'> {
  const regaloCents = regaloDe(c);
  const suyo = (...metodos: string[]) => (metodos.includes(c.metodo ?? '') ? regaloCents : 0);
  const bizumDeAntes = c.metodo === 'bizum' && !n(c.bizum_cents);
  return {
    efectivoCents: n(c.efectivo_cents) - suyo('efectivo'),
    tarjetaCents: n(c.datafono_cents) - suyo('datafono', 'mixto'),
    bizumCents: n(bizumDeAntes ? c.online_cents : c.bizum_cents) - suyo('bizum'),
    onlineCents: (bizumDeAntes ? 0 : n(c.online_cents)) - suyo('online'),
    regaloCents,
  };
}

export function resumenDia(cobros: CobroDia[]): ResumenDia {
  const r: ResumenDia = {
    ingresosCents: 0, cobradoHoyCents: 0, senalesCents: 0, propinasCents: 0, descuentosCents: 0, efectivoCents: 0, tarjetaCents: 0, bizumCents: 0, onlineCents: 0,
    regaloCents: 0, cobros: cobros.length,
  };
  for (const c of cobros) {
    r.ingresosCents += n(c.total_cents) - n(c.propina_cents);
    r.propinasCents += n(c.propina_cents);
    r.descuentosCents += n(c.descuento_cents);
    const senal = Math.min(n(c.senal_cents), n(c.online_cents));
    r.senalesCents += senal;
    const entro = porFormaDePago({ ...c, online_cents: n(c.online_cents) - senal });
    r.efectivoCents += entro.efectivoCents;
    r.tarjetaCents += entro.tarjetaCents;
    r.bizumCents += entro.bizumCents;
    r.onlineCents += entro.onlineCents;
    r.regaloCents += entro.regaloCents;
  }
  r.cobradoHoyCents = r.ingresosCents - r.senalesCents - r.regaloCents;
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

/** Como se pago, para leerlo. Con una tarjeta regalo de por medio se dice, y lo demas solo si puso algo. */
export function comoSePago(c: CobroDia): string {
  const { efectivoCents, tarjetaCents, bizumCents, regaloCents } = porFormaDePago(c);
  if (regaloCents === 0) return METODO_LABEL[c.metodo ?? ''] ?? c.metodo ?? '';
  const resto = [efectivoCents > 0 ? 'efectivo' : '', tarjetaCents > 0 ? 'tarjeta' : '', bizumCents > 0 ? 'Bizum' : ''].filter(Boolean).join(', ');
  const texto = resto ? `${resto} y tarjeta regalo` : 'tarjeta regalo';
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
