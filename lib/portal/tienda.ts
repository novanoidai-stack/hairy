// La tienda de un negocio, sin red ni pantalla: que se dice de cada cosa, cuanto se puede apartar y que
// se recuerda en este movil. Lo que pide datos esta en tiendaRed.ts.
//
// Quien manda es la base de datos (tienda_apartar): esto solo evita ofrecer lo que ya se sabe que no.

import type { MarcaNegocio } from '@/lib/negocio/enlaces';

export interface Producto {
  id: string;
  nombre: string;
  detalle: string | null;
  // Lo que apunta el negocio de esa unidad: «primera edicion», «sin caja».
  nota: string | null;
  categoria: string | null;
  precio_cents: number;
  imagen: string | null;
  // De 0 a 5, las que hay. 6 quiere decir «mas de cinco», y no se cuentan.
  quedan: number;
}

export interface TiendaPublica extends MarcaNegocio {
  // `hasta`: el plazo que tendria lo que se aparte ahora.
  tienda: { nombre: string; nota: string | null; por_persona: number; hasta: string };
  zona: string;
  captcha_site_key: string | null;
  // Null: con el club cerrado, comprar no da fichas.
  fichas_por_euro: number | null;
  productos: Producto[];
}

export interface Apartado {
  id: string;
  codigo: string;
  producto: string;
  producto_id: string | null;
  precio_cents: number;
  unidades: number;
  hasta: string;
  estado: 'apartado' | 'vendido' | 'soltado' | 'caducado';
}

export const CON_BUSCADOR = 12;
const RECORDAR = 20; // tienda_mios no mira mas.

export type Quedan = 'ninguna' | 'ultima' | 'pocas' | 'de_sobra';

export function cuantasQuedan(quedan: number): Quedan {
  if (quedan <= 0) return 'ninguna';
  if (quedan === 1) return 'ultima';
  return quedan <= 5 ? 'pocas' : 'de_sobra';
}

// «general» es lo que pone el almacen cuando nadie elige categoria: hacia fuera no dice nada.
const categoriaDe = (p: Pick<Producto, 'categoria'>) => {
  const c = p.categoria?.trim() ?? '';
  return c.toLowerCase() === 'general' ? '' : c;
};

export function categorias(productos: Pick<Producto, 'categoria'>[]): string[] {
  return [...new Set(productos.map(categoriaDe).filter(Boolean))];
}

const llano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Busca cada palabra por separado y sin tildes: «dragon brasas» encuentra «Dragón de brasas». */
export function filtrar<T extends Pick<Producto, 'nombre' | 'detalle' | 'nota' | 'categoria'>>(productos: T[], categoria: string | null, busca: string): T[] {
  const palabras = llano(busca).split(/\s+/).filter(Boolean);
  return productos.filter((p) => {
    if (categoria && categoriaDe(p) !== categoria) return false;
    const texto = llano([p.nombre, p.detalle, p.nota, p.categoria].filter(Boolean).join(' '));
    return palabras.every((x) => texto.includes(x));
  });
}

/** Las que da al pagarlo, contadas como en caja (club_por_cobro): hacia abajo y sobre el total. */
export function fichasQueDa(centimos: number, unidades: number, porEuro: number | null): number {
  return porEuro ? Math.floor((centimos * unidades * porEuro) / 100) : 0;
}

export function vivos(mios: Apartado[], ahora: Date): Apartado[] {
  return mios.filter((a) => a.estado === 'apartado' && new Date(a.hasta) > ahora);
}

/** Cuantas unidades se pueden pedir. Cero: ya tiene las que se guardan por persona, o no quedan. */
export function cabenAun(quedan: number, porPersona: number, mios: Apartado[], ahora: Date): number {
  const tengo = vivos(mios, ahora).reduce((n, a) => n + a.unidades, 0);
  return Math.max(0, Math.min(quedan, porPersona - tengo));
}

/**
 * Que decir cuando se pasa de las que se guardan por persona. Pidiendo una, ya las tiene todas; pidiendo varias,
 * puede que aun le quepa alguna: el servidor no dice cuantas tiene, y desde otro movil no se ven.
 */
export function textoTope(porPersona: number, pedidas: number): 'tope' | 'tope_1' | 'tope_menos' {
  if (pedidas > 1) return 'tope_menos';
  return porPersona === 1 ? 'tope_1' : 'tope';
}

/** Lo nuevo, lo primero. El mismo apartado no sale dos veces aunque llegue dos veces. */
export function recordar(mios: Apartado[], nuevo: Apartado): Apartado[] {
  return [nuevo, ...mios.filter((a) => a.id !== nuevo.id)].slice(0, RECORDAR);
}

/**
 * Lo que hay guardado en el movil con lo que dice el servidor. Se quita lo recogido y lo soltado; lo que
 * ha caducado se queda dos dias para poder decirlo. Lo que el servidor no conteste se deja como estaba:
 * el codigo tiene que verse tambien en un local sin cobertura.
 */
export function alDia(mios: Apartado[], servidor: Apartado[], ahora: Date): Apartado[] {
  const suyos = new Map(servidor.map((a) => [a.id, a]));
  return mios
    .map((a) => suyos.get(a.id) ?? a)
    .map((a): Apartado => (a.estado === 'apartado' && new Date(a.hasta) <= ahora ? { ...a, estado: 'caducado' } : a))
    .filter((a) => a.estado === 'apartado' || (a.estado === 'caducado' && ahora.getTime() - new Date(a.hasta).getTime() < 2 * 86400000));
}

/** La clave de un envio. Se repite tal cual al reintentar: es lo que impide apartar dos veces. */
export function claveNueva(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((n) => n.toString(16).padStart(2, '0')).join('');
}

/** Lo que se guarda en el movil al mandar, por si la respuesta no llega nunca. */
export interface Envio {
  clave: string;
  cuando: number;
}

const VIDA_ENVIO_MS = 2 * 3600000;

/** La clave de un envio del que no se supo nada. Pasado un rato ya no se pregunta por el: lo que se pida es otra cosa. */
export function claveSinRespuesta(guardado: unknown, ahora: number): string | null {
  const e = guardado as Partial<Envio> | null;
  if (typeof e?.clave !== 'string' || typeof e.cuando !== 'number') return null;
  const edad = ahora - e.cuando;
  return edad >= 0 && edad < VIDA_ENVIO_MS ? e.clave : null;
}

/** «Apartar esta carta» solo si lo es: lo dice su categoria y, si no tiene, el nombre de la tienda. */
export function sonCartas(tienda: string, p: Pick<Producto, 'categoria'>): boolean {
  return /^cartas?$/i.test(categoriaDe(p) || tienda.trim());
}

/** Con cartas a la venta todos los huecos son verticales; sin ellas, cuadrados. Uno solo para que no baile la rejilla. */
export function vendeCartas(tienda: string, productos: Pick<Producto, 'categoria'>[]): boolean {
  return productos.some((p) => sonCartas(tienda, p));
}

/** Una carta de coleccion mide 63 x 88: si la foto tiene esa forma, se ensena como lo que es. */
export function esCarta(ancho: number, alto: number): boolean {
  return ancho > 0 && alto > 0 && Math.abs(ancho / alto - 63 / 88) < 0.025;
}
