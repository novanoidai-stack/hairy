// El enlace con el que un trabajador recien invitado elige su contrasena. El de Supabase caduca en una
// hora y lo gasta cualquiera que lo abra, tambien el antivirus del correo: quien lo mira por la tarde se
// encuentra la puerta cerrada. Este lo firmamos nosotros: vale una semana, mirarlo no lo gasta y deja de
// servir en cuanto la cuenta tiene contrasena (eso lo comprueba abrir-invitacion).
import { claveServicio } from './claveServicio.ts';

export const DIAS_INVITACION = 7;
const CUENTA = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const HMAC = { name: 'HMAC', hash: 'SHA-256' };
const bytes = (t: string) => new TextEncoder().encode(t);

// Una llave propia, sacada de la de servicio: con la maestra no se firma nada que salga en un correo.
async function llave(): Promise<CryptoKey> {
  const maestra = await crypto.subtle.importKey('raw', bytes(claveServicio()), HMAC, false, ['sign']);
  const propia = await crypto.subtle.sign('HMAC', maestra, bytes('mecha/invitacion/1'));
  return crypto.subtle.importKey('raw', propia, HMAC, false, ['sign', 'verify']);
}

function aTexto(b: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function aBytes(t: string): Uint8Array<ArrayBuffer> | null {
  try {
    return Uint8Array.from(atob(t.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

export async function firmarInvitacion(cuenta: string, ahora = Date.now()): Promise<string> {
  const datos = `${cuenta}.${Math.floor(ahora / 1000) + DIAS_INVITACION * 86400}`;
  return `${datos}.${aTexto(await crypto.subtle.sign('HMAC', await llave(), bytes(datos)))}`;
}

export async function leerInvitacion(codigo: string, ahora = Date.now()): Promise<{ cuenta: string } | { error: 'no_valida' | 'caducada' }> {
  const [cuenta = '', hasta = '', firma = '', ...resto] = codigo.split('.');
  const suya = aBytes(firma);
  if (resto.length || !CUENTA.test(cuenta) || !/^\d{10}$/.test(hasta) || !suya) return { error: 'no_valida' };
  if (!await crypto.subtle.verify('HMAC', await llave(), suya, bytes(`${cuenta}.${hasta}`))) return { error: 'no_valida' };
  return Number(hasta) * 1000 < ahora ? { error: 'caducada' } : { cuenta };
}
