// Arqueo de caja: contar lo que hay en el cajon y ver si cuadra.
//
// El arqueo es CIEGO: quien cierra teclea lo que ha contado sin ver antes lo
// que el sistema espera. El teorico lo calcula el servidor en el momento del
// cierre (cerrar_caja) y lo devuelve ya con la diferencia. Por eso aqui no hay
// nada que "prevea" el descuadre: solo se ayuda a contar.

import { formatEUR } from '../dinero';

/** Billetes y monedas de euro, de mayor a menor, en centimos. */
export const DENOMINACIONES_EUR: readonly number[] = [
  50000, 20000, 10000, 5000, 2000, 1000, // billetes
  500, 200, 100, 50, 20, 10, 5, 2, 1,    // monedas
];

export type Conteo = Record<number, number>;

/** Lo que suma el conteo de billetes y monedas, en centimos. */
export function totalContado(conteo: Conteo): number {
  return Object.entries(conteo).reduce((suma, [valor, cantidad]) => {
    const v = Number(valor);
    const c = Number(cantidad);
    if (!Number.isFinite(v) || !Number.isFinite(c) || c <= 0) return suma;
    return suma + v * c;
  }, 0);
}

export type Gravedad = 'cuadra' | 'leve' | 'grave';

/**
 * Como de serio es un descuadre.
 *
 * Los umbrales van en euros absolutos y no en porcentaje a proposito: a un
 * salon le duele igual que falten 20 EUR un martes flojo que un sabado bueno,
 * y con porcentaje el dia flojo saltaria siempre y el bueno nunca.
 */
export function gravedadDescuadre(descuadreCents: number): Gravedad {
  const abs = Math.abs(descuadreCents);
  if (abs === 0) return 'cuadra';
  if (abs <= 500) return 'leve';   // hasta 5 EUR: cambio mal dado, pasa
  return 'grave';
}

/** Texto del descuadre en lenguaje de mostrador. */
export function textoDescuadre(descuadreCents: number): string {
  if (descuadreCents === 0) return 'La caja cuadra.';
  const importe = formatEUR(Math.abs(descuadreCents));
  return descuadreCents > 0 ? `Sobran ${importe}.` : `Faltan ${importe}.`;
}

export type ResumenCierre = {
  numeroZ: number;
  fondoInicialCents: number;
  teoricoEfectivoCents: number;
  contadoEfectivoCents: number;
  descuadreCents: number;
  teoricoDatafonoCents?: number;
  teoricoOnlineCents?: number;
  teoricoBizumCents?: number;
  /** Pagado con tarjetas regalo. No esta en el cajon: entro al venderlas. */
  teoricoRegaloCents?: number;
  gastosEfectivoCents?: number;
  movimientosCents?: number;
  gravedad: Gravedad;
  texto: string;
};

/** Da forma a lo que devuelve cerrar_caja para pintarlo. */
export function resumenDeCierre(respuesta: {
  numero_z: number;
  fondo_inicial_cents: number;
  teorico_efectivo_cents: number;
  contado_efectivo_cents: number;
  descuadre_cents: number;
  teorico_datafono_cents?: number;
  teorico_online_cents?: number;
  teorico_bizum_cents?: number;
  teorico_regalo_cents?: number;
  gastos_efectivo_cents?: number;
  movimientos_cents?: number;
}): ResumenCierre {
  return {
    numeroZ: respuesta.numero_z,
    fondoInicialCents: respuesta.fondo_inicial_cents,
    teoricoEfectivoCents: respuesta.teorico_efectivo_cents,
    contadoEfectivoCents: respuesta.contado_efectivo_cents,
    descuadreCents: respuesta.descuadre_cents,
    teoricoDatafonoCents: respuesta.teorico_datafono_cents,
    teoricoOnlineCents: respuesta.teorico_online_cents,
    teoricoBizumCents: respuesta.teorico_bizum_cents,
    teoricoRegaloCents: respuesta.teorico_regalo_cents,
    gastosEfectivoCents: respuesta.gastos_efectivo_cents,
    movimientosCents: respuesta.movimientos_cents,
    gravedad: gravedadDescuadre(respuesta.descuadre_cents),
    texto: textoDescuadre(respuesta.descuadre_cents),
  };
}

/** Lo que deberia haber en el cajon: cambio, mas lo cobrado en efectivo, menos lo gastado de ahi, mas lo metido o sacado a mano. */
export function efectivoEsperado(s: {
  fondo_inicial_cents?: number | null;
  efectivo_cents?: number | null;
  gastos_efectivo_cents?: number | null;
  movimientos_cents?: number | null;
}): number {
  return (s.fondo_inicial_cents ?? 0) + (s.efectivo_cents ?? 0) - (s.gastos_efectivo_cents ?? 0) + (s.movimientos_cents ?? 0);
}

/** Etiqueta de una denominacion: "50 €" o "20 cent". */
export function etiquetaDenominacion(cents: number): string {
  return cents >= 100 ? `${cents / 100} €` : `${cents} cent`;
}
