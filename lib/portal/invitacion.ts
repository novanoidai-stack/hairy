// Quien te ha invitado al club (?amigo=<codigo>). Se guarda al entrar en la reserva: entre medias puede
// recargar la pagina o salir a pagar la senal, y se usa al acabar.
import { guardarSesion, leerSesion } from './almacen';

export function recordarInvitacion(slug: string): void {
  const codigo = new URLSearchParams(window.location.search).get('amigo')?.trim().toUpperCase() ?? '';
  if (/^[A-Z0-9]{4,12}$/.test(codigo)) guardarSesion(`amigo:${slug}`, codigo);
}

export const quienInvita = (slug: string): string | null => leerSesion<string>(`amigo:${slug}`);
