// La llave del club: lo que hay detras de la almohadilla en el enlace personal (/club#<llave>). Quien la
// tiene entra sin contrasena, asi que no se ensena, no viaja en la direccion y no sale de este movil. La
// guarda la pagina del club y la usa tambien la tienda, para apartar sin volver a pedir el nombre.
import { guardarLocal, leerLocal } from './almacen';

const FORMA = /^[a-f0-9]{24,64}$/;

export function leerLlave(slug: string): string | null {
  const v = leerLocal<string>(`club-llave:${slug}`);
  return typeof v === 'string' && FORMA.test(v) ? v : null;
}

export function guardarLlave(slug: string, llave: string | null): void {
  guardarLocal(`club-llave:${slug}`, llave);
}

/** La llave que venga en la direccion, sin tocarla. */
export function llaveDeLaDireccion(hash: string): string | null {
  const v = hash.replace(/^#/, '').trim().toLowerCase();
  return FORMA.test(v) ? v : null;
}
