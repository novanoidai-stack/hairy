// Que hace falta para que un producto se vea en la web, dicho igual en su ficha, en la lista y al subir fotos. Las mismas
// condiciones las pone el servidor: lo que no las cumple no sale, aunque siga marcado.
import type { UnidadMedida } from '../inventario/escandallo';

interface Vendible { precio_cents: number; unidad_medida?: UnidadMedida | null }

type PorQueNo = 'medida' | 'precio';

export function porQueNoSale(p: Vendible): PorQueNo | null {
  if ((p.unidad_medida ?? 'unidades') !== 'unidades') return 'medida';
  return p.precio_cents > 0 ? null : 'precio';
}

/** Lo que falta para que la tienda se vea desde la calle, para decirlo detras de «cuando». Null si ya se ve, o si no se sabe. */
export function cuandoSeVe(panel: { viva: boolean; ajustes: { abierta: boolean } } | null): string | null {
  if (!panel || panel.viva) return null;
  return panel.ajustes.abierta ? 'enciendas tu portal' : 'abras la tienda';
}

/** Lo que se lee debajo de «En la web». `apartadas`: las unidades que ya esperan a alguien. */
export function comoSeVe(p: Vendible & { stock_actual: number }, publicado: boolean, apartadas: number, cuando: string | null): string {
  const no = porQueNoSale(p);
  if (no === 'medida') return `En la web se vende por unidades, y este se mide en ${p.unidad_medida}.`;
  if (!publicado) return 'Nadie lo ve en tu tienda.';
  if (no === 'precio') return 'No sale: le falta el precio. Pónselo en «Datos del producto».';
  if (cuando) return `Se verá cuando ${cuando}.`;
  if (p.stock_actual <= 0) return 'Sale al final, como agotado.';
  return apartadas >= p.stock_actual ? 'Se ve en tu tienda, pero está todo apartado.' : 'Se ve en tu tienda y se puede apartar.';
}
