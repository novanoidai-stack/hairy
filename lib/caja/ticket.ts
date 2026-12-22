// La cuenta de un ticket antes de cobrar, sacada de CobroSheet para poder probarla. Es la misma
// aritmetica: aqui no se decide nada nuevo. El servidor vuelve a calcular y es quien manda.
//
// Con bono la cita la cubre el bono: el descuento solo alcanza a lo que si se cobra (lineas y
// extras) y la tarjeta regalo no se aplica. La propina nunca entra en la base del descuento.
//
// Un vale del club quita despues del descuento a mano y antes de la tarjeta regalo. Cuanto quita lo dice
// lib/club/vales; aqui solo se asegura de que no pase de lo que queda.

export type EntradaTicket = {
  /** Lo que queda de los servicios, ya neto de senal y con las correcciones hechas. */
  baseCents: number;
  addonsCents: number;
  lineasCents: number;
  descuento: number;
  descuentoTipo: 'eur' | 'pct';
  propinaCents: number;
  usarBono: boolean;
  /** Saldo de la tarjeta regalo elegida; 0 si no se usa. */
  saldoTarjetaCents: number;
  /** Lo que quita un vale del club; sin vale, nada. */
  valeCents?: number;
};

export type TotalesTicket = {
  pendienteCents: number;
  /** Solo el puesto a mano. Al servidor va sumado con el del vale. */
  descuentoCents: number;
  valeAplicadoCents: number;
  netoCents: number;
  tarjetaAplicadaCents: number;
  totalCents: number;
};

export function calcularTicket(e: EntradaTicket): TotalesTicket {
  const pendienteCents = e.baseCents + e.addonsCents + e.lineasCents;
  const baseDescuento = e.usarBono ? e.lineasCents + e.addonsCents : pendienteCents;
  // Nunca mas de lo que hay: lo que se apunta como descuento es lo que se ha descontado.
  const descuentoCents = Math.min(Math.max(0, baseDescuento), e.descuentoTipo === 'pct'
    ? Math.round((baseDescuento * Math.min(100, e.descuento)) / 100)
    : Math.round(e.descuento * 100));
  const valeAplicadoCents = e.usarBono ? 0 : Math.min(e.valeCents ?? 0, Math.max(0, pendienteCents - descuentoCents));
  const netoCents = Math.max(0, pendienteCents - descuentoCents - valeAplicadoCents);
  const tarjetaAplicadaCents = Math.min(e.saldoTarjetaCents, netoCents);
  const totalCents = e.usarBono
    ? Math.max(0, e.lineasCents + e.addonsCents - descuentoCents) + e.propinaCents
    : (netoCents - tarjetaAplicadaCents) + e.propinaCents;
  return { pendienteCents, descuentoCents, valeAplicadoCents, netoCents, tarjetaAplicadaCents, totalCents };
}

/** Reparto efectivo y datafono: el datafono es el resto, asi que siempre cuadra. */
export function repartoMixto(totalCents: number, efectivoCents: number) {
  const efectivo = Math.min(Math.max(0, efectivoCents), totalCents);
  return { efectivoCents: efectivo, datafonoCents: Math.max(0, totalCents - efectivo) };
}

/**
 * El descuento a mano, repartido entre las citas del cobro segun lo que queda por pagar de cada una. Entero en la
 * primera no siempre cabe: con tres citas de 10 € y la mitad de descuento, la pantalla decia 15 € y se cobraban 20.
 */
export function repartirDescuento(descuentoCents: number, quedan: readonly number[]): number[] {
  const total = quedan.reduce((s, q) => s + q, 0);
  const descuento = Math.min(Math.max(0, descuentoCents), total);
  let suma = 0;
  let puesto = 0;
  return quedan.map((q) => {
    suma += q;
    const hasta = total > 0 ? Math.round((descuento * suma) / total) : 0;
    const parte = hasta - puesto;
    puesto = hasta;
    return parte;
  });
}
