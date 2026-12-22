// Las cuentas del club: lo que cuesta, lo que da un cobro y lo que hay que gastar para un premio. Puro.
import type { AjustesClub, PremioClub } from './tipos.ts';

/**
 * Lo que cuesta un mes en el que se llevan todo lo que hay en el mostrador. Lo que no tiene tope no se puede
 * sumar y lo que no lleva puesto su coste sumaria cero: los dos se devuelven aparte para decirlo.
 */
export function costeDelMostrador(premios: readonly PremioClub[]) {
  const puestos = premios.filter((p) => p.activo && p.al_mes !== 0);
  const conTope = puestos.filter((p) => p.al_mes !== null);
  return {
    cents: conTope.reduce((s, p) => s + (p.al_mes ?? 0) * p.coste_cents, 0),
    sinTope: puestos.filter((p) => p.al_mes === null),
    sinCoste: conTope.filter((p) => p.coste_cents === 0),
  };
}

/** Lo que hay que gastar en servicios para juntar esas fichas, en centimos. Null si gastar no da fichas. */
export function gastoPara(fichas: number, porEuro: number): number | null {
  if (porEuro <= 0 || fichas <= 0) return null;
  return Math.ceil((fichas * 100) / porEuro);
}

/**
 * Las fichas de una venta, con la cuenta del servidor (club_apuntar_cobro): solo lo pagado, sin propina, y
 * cada parte a su precio. Sirve para avisar antes de cobrar; las que valen son las que apunta el servidor.
 */
export function fichasDeVenta(
  v: { serviciosCents: number; productosCents: number; netoCents: number },
  a: Pick<AjustesClub, 'por_euro' | 'por_euro_tienda'>,
): number {
  const bruto = v.serviciosCents + v.productosCents;
  if (bruto <= 0 || v.netoCents <= 0) return 0;
  const neto = Math.min(v.netoCents, bruto);
  // Se multiplica antes de dividir: con enteros la cuenta es exacta.
  const parte = (cents: number, por: number) => Math.floor((cents * neto * por) / (bruto * 100));
  return parte(v.serviciosCents, a.por_euro) + parte(v.productosCents, a.por_euro_tienda);
}

/** Que parte de lo cobrado se ha ido en premios, en tanto por ciento. Null si aun no hay cobros o no se sabe. */
export function parteEnPremios(costeCents: number, cobradoCents: number | null): number | null {
  return cobradoCents ? (costeCents / cobradoCents) * 100 : null;
}
