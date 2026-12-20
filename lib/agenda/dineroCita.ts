// Cuanto se cobra de una cita y de que citas. Puro y con tests porque aqui un
// fallo es dinero.
//
// La regla de los importes la tiene `crear_cobro_desde_cita`: servicio de
// catalogo + extras + lineas − señal pagada. Aqui se calcula lo mismo para
// poder escribir «Cobrar 45 €» en el boton antes de abrir el cobro; el total que
// vale es siempre el del servidor. `CobroSheet` recibe `pendienteCents` SIN
// extras ni productos, porque los suma el, y por eso van separados.
import { sinCarrilPropio } from '../constants.ts';
import { esReservaGrupo, eslabonesParaPintar, type CitaEncadenable } from './cadena.ts';

const PAGADO = new Set(['completado', 'pagado', 'succeeded', 'paid']);

export interface PagoCita {
  id?: string;
  tipo?: string | null;
  estado?: string | null;
  importe_cents?: number | null;
  metodo?: string | null;
  pasarela?: string | null;
  paid_at?: string | null;
}

export function senalPagadaCents(pagos?: PagoCita[] | null): number {
  return (pagos ?? [])
    .filter((p) => p.tipo === 'senal' && PAGADO.has(p.estado ?? ''))
    .reduce((s, p) => s + (p.importe_cents ?? 0), 0);
}

/** Fianza retenida en tarjeta: se captura si no viene, se libera si viene. */
export function fianzaRetenida(pagos?: PagoCita[] | null): PagoCita | null {
  return (pagos ?? []).find((p) => p.tipo === 'senal' && p.estado === 'retenido') ?? null;
}

export type EstadoSenal =
  | { tipo: 'ninguna' }
  | { tipo: 'pendiente'; cents: number; enviada: boolean }
  | { tipo: 'pagada'; cents: number }
  | { tipo: 'retenida'; cents: number; pagoId: string | null };

export interface DatosSenal {
  deposito_requerido?: boolean | null;
  deposito_pagado?: boolean | null;
  deposito_importe?: number | string | null;
  senal_enviada?: boolean | null;
  pagos?: PagoCita[] | null;
}

export function estadoSenal(d: DatosSenal): EstadoSenal {
  const hold = fianzaRetenida(d.pagos);
  if (hold) {
    return { tipo: 'retenida', cents: hold.importe_cents ?? 0, pagoId: hold.id ?? null };
  }
  const pagada = senalPagadaCents(d.pagos);
  if (pagada > 0) return { tipo: 'pagada', cents: pagada };
  const pedidaCents = Math.round(Number(d.deposito_importe ?? 0) * 100);
  if (d.deposito_requerido && d.deposito_pagado) return { tipo: 'pagada', cents: pedidaCents };
  if (d.deposito_requerido) {
    return { tipo: 'pendiente', cents: pedidaCents, enviada: !!d.senal_enviada };
  }
  return { tipo: 'ninguna' };
}

export interface CitaCobrable extends CitaEncadenable {
  cobrada?: boolean | null;
  servicio_id?: string | null;
}

/**
 * De que citas se cobraria al pulsar Cobrar en esta.
 *
 * Una cadena es una sola visita y se cobra junta, pero sin lo que ya esta cobrado
 * (el servidor lo rechaza con `cita_ya_cobrada` y el cobro salia a medias) ni los
 * tramos anulados o a los que no vino. Una reserva de grupo son personas
 * distintas: cada una paga lo suyo, salvo que se pida lo contrario.
 */
export function citasACobrar<T extends CitaCobrable>(
  cita: T,
  todas: T[] | null | undefined,
  modo: 'auto' | 'solo_esta' | 'todas' = 'auto',
): T[] {
  if (modo === 'solo_esta' || !cita.grupo_id || !todas) return [cita];
  if (modo === 'auto' && esReservaGrupo(cita.grupo_id, todas)) return [cita];
  const cadena = eslabonesParaPintar(cita.grupo_id, todas, sinCarrilPropio) as T[];
  const pendientes = cadena.filter((c) => !c.cobrada);
  return pendientes.length > 0 ? pendientes : [cita];
}

export interface LineaResumen {
  /** Precio de catalogo del servicio, en centimos. */
  servicioCents: number;
  extrasCents?: number;
  productosCents?: number;
  /** Lo que se cobra por ir a domicilio. Va como linea propia del ticket, no dentro del servicio. */
  desplazamientoCents?: number;
  senalCents?: number;
}

export interface ResumenCobro {
  /** Lo que recibe CobroSheet: servicios menos señal. */
  pendienteCents: number;
  senalCents: number;
  extrasCents: number;
  productosCents: number;
  desplazamientoCents: number;
  /** Lo que queda por pagar. */
  totalCents: number;
  /** Lo que vale todo, sin descontar la señal. */
  brutoCents: number;
}

/**
 * La señal se descuenta cita a cita y nunca deja una en negativo: una señal de
 * 30 € en una cita de 20 € no rebaja la siguiente de la cadena, igual que en la RPC.
 */
export function resumenCobro(lineas: LineaResumen[]): ResumenCobro {
  let pendienteCents = 0;
  let senalCents = 0;
  let extrasCents = 0;
  let productosCents = 0;
  let desplazamientoCents = 0;
  let totalCents = 0;
  let brutoCents = 0;
  for (const l of lineas) {
    const extras = l.extrasCents ?? 0;
    const productos = (l.productosCents ?? 0) + (l.desplazamientoCents ?? 0);
    const senal = l.senalCents ?? 0;
    pendienteCents += Math.max(0, l.servicioCents - senal);
    senalCents += senal;
    extrasCents += extras;
    productosCents += l.productosCents ?? 0;
    desplazamientoCents += l.desplazamientoCents ?? 0;
    totalCents += Math.max(0, l.servicioCents + extras + productos - senal);
    brutoCents += l.servicioCents + extras + productos;
  }
  return { pendienteCents, senalCents, extrasCents, productosCents, desplazamientoCents, totalCents, brutoCents };
}

export const aCents = (euros: number | string | null | undefined): number =>
  Math.round(Number(euros ?? 0) * 100) || 0;

/**
 * La linea del ticket que cobra el desplazamiento de una cita a domicilio. Sin catalogo detras
 * (no hay ref_id) y como servicio: es trabajo, no un producto, y asi lo cuenta Informes.
 */
export function lineaDesplazamiento(cents: number): Array<{ nombre: string; precio: string; cantidad: string; tipo: 'servicio' }> {
  if (!(cents > 0)) return [];
  return [{ nombre: 'Desplazamiento', precio: String(cents / 100), cantidad: '1', tipo: 'servicio' }];
}
