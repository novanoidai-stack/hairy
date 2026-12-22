// La llave y la direccion: cuando se quita de la barra, cuando se queda y que no salga nunca de este movil.

import { sinAlmohadilla } from '@/lib/portal/club';
import { guardarLlave, leerLlave } from '@/lib/portal/llave';

/** Pone la llave detras de la almohadilla, o la quita. Ni el historial ni nadie se entera. */
export function ponerEnLaBarra(llave: string | null): void {
  const { pathname, search } = window.location;
  window.history.replaceState(window.history.state, '', `${pathname}${search}${llave ? `#${llave}` : ''}`);
}

/**
 * Se queda con esta llave (o con ninguna) y limpia la barra. Donde el navegador no deja guardar nada se queda en la
 * direccion: es lo unico que hace que al recargar se siga dentro.
 */
export function dejarLlave(slug: string, llave: string | null): void {
  guardarLlave(slug, llave);
  ponerEnLaBarra(llave && leerLlave(slug) !== llave ? llave : null);
}

/** Las medidas de visitas mandan la direccion entera, y detras de la almohadilla puede ir la llave: se les quita. */
export function medirSinLlave(): void {
  const limpiar = ['beforeSend', <T extends { url: string }>(medida: T): T => ({ ...medida, url: sinAlmohadilla(medida.url) })];
  Object.assign(window, { vaq: [limpiar], siq: [limpiar] });
}
