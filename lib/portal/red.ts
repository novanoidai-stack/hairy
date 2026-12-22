// Cliente minimo de las paginas publicas. Sustituye a supabase-js: el portal solo llama a RPC y a
// edge functions, y para eso sobran 100 KB de libreria. La clave es la publishable, publica por
// diseno, y entra en el build desde la misma variable que la app (scripts/build-portal.mjs).

import { reportarErrorPortal } from './reportar';

const URL_BASE = process.env.EXPO_PUBLIC_SUPABASE_URL as string;
const CLAVE = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY as string;

const CABECERAS = {
  apikey: CLAVE,
  Authorization: `Bearer ${CLAVE}`,
  'Content-Type': 'application/json',
};

const ESPERA_MS = 15000;

export class ErrorPortal extends Error {
  // `deRed` distingue "no ha llegado respuesta" de "el servidor ha dicho que no". Importa al
  // reservar: sin respuesta, la cita puede haberse guardado igualmente.
  constructor(mensaje: string, readonly codigo?: string, readonly deRed = false, readonly estado = 0) {
    super(mensaje);
    this.name = 'ErrorPortal';
  }

  // No se sabe si se ha hecho: o no ha llegado nada, o contesta un intermediario (502, 503, 504), a veces con su propia
  // frase en JSON. Lo que lleva clave se repite con la misma.
  get sinRespuesta(): boolean {
    return this.deRed || this.estado >= 500;
  }
}

interface Contestacion {
  ok: boolean;
  estado: number;
  texto: string;
}

// La respuesta entera, con su cuerpo: si se corta a mitad, el servidor lo ha hecho igual y aqui no se sabe el que.
async function enviar(url: string, cuerpo: unknown): Promise<Contestacion> {
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), ESPERA_MS);
  try {
    const res = await fetch(url, { method: 'POST', headers: CABECERAS, body: JSON.stringify(cuerpo), signal: control.signal });
    return { ok: res.ok, estado: res.status, texto: await res.text() };
  } catch {
    throw new ErrorPortal('red', undefined, true);
  } finally {
    clearTimeout(reloj);
  }
}

// undefined: no hay quien lo lea.
function leerJson(texto: string): unknown {
  try {
    return JSON.parse(texto);
  } catch {
    return undefined;
  }
}

// `P0001` es un `raise exception` de la propia RPC: una negativa con su frase (hueco ocupado,
// demasiados intentos). No es un fallo y mandarlo a errores_cliente lo llenaria de ruido.
async function pedirRpc<T>(nombre: string, params: Record<string, unknown>): Promise<T> {
  const res = await enviar(`${URL_BASE}/rest/v1/rpc/${nombre}`, params);
  const datos = leerJson(res.texto);
  if (res.ok) {
    // Todas las RPC de estas paginas contestan JSON. Un «bien» que no lo es no lo ha dicho el servidor.
    if (datos === undefined) throw new ErrorPortal('red', undefined, true, res.estado);
    return datos as T;
  }
  const fallo = (datos ?? {}) as { message?: string; code?: string };
  const error = new ErrorPortal(fallo.message || `HTTP ${res.estado}`, fallo.code, false, res.estado);
  if (fallo.code !== 'P0001') reportarErrorPortal(error, 'operativo');
  throw error;
}

// Leer se puede repetir sin miedo, y un movil en la calle pierde la red a ratos.
export async function leer<T>(nombre: string, params: Record<string, unknown>): Promise<T> {
  try {
    return await pedirRpc<T>(nombre, params);
  } catch (e) {
    if (!(e instanceof ErrorPortal) || !e.deRed) throw e;
    return pedirRpc<T>(nombre, params);
  }
}

// Escribir nunca se repite solo: el primer intento pudo llegar aunque la respuesta no volviera.
export function escribir<T>(nombre: string, params: Record<string, unknown>): Promise<T> {
  return pedirRpc<T>(nombre, params);
}

export interface RespuestaEdge<T> {
  ok: boolean;
  datos: T | null;
}

export async function llamarEdge<T>(nombre: string, cuerpo: unknown): Promise<RespuestaEdge<T>> {
  const res = await enviar(`${URL_BASE}/functions/v1/${nombre}`, cuerpo);
  return { ok: res.ok, datos: (leerJson(res.texto) ?? null) as T | null };
}

// Para quien solo necesita mandar y olvidar: el fallo se apunta, nunca sube a la pantalla.
export function enviarSinEsperar(nombre: string, params: Record<string, unknown>): void {
  enviar(`${URL_BASE}/rest/v1/rpc/${nombre}`, params).catch(() => undefined);
}
