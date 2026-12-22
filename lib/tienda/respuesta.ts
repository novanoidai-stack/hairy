// Que ha pasado con una peticion de la tienda: si el servidor ha dicho que no, o si no ha llegado a contestar. Se
// distinguen porque de un no se aprende algo, y sin respuesta no se sabe si llego a hacerse.

/** Un no del servidor, con su frase para quien lo lee. */
export class ErrorTienda extends Error {
  constructor(readonly codigo: string, mensaje: string) { super(mensaje); }
}

/** Lo que se espera a una respuesta antes de decir que no llega. */
const ESPERA_MS = 10_000;

/** Una peticion colgada no puede dejar una pantalla cargando, ni un boton girando, para siempre. */
export function conTope<T>(peticion: PromiseLike<T>, ms = ESPERA_MS): Promise<T> {
  let reloj: ReturnType<typeof setTimeout>;
  return Promise.race([
    Promise.resolve(peticion),
    new Promise<never>((_, mal) => { reloj = setTimeout(() => mal(new Error('sin_respuesta')), ms); }),
  ]).finally(() => clearTimeout(reloj));
}

export const sinRespuesta = (e: unknown): boolean => String((e as Error | null)?.message) === 'sin_respuesta';

/**
 * No ha contestado la base de datos. Sus negativas llevan siempre codigo; lo que dice la pasarela cuando no llega a ella
 * (502, 504), no.
 */
export function esDeRed(e: unknown): boolean {
  if (!e || e instanceof ErrorTienda) return false;
  const { code, message } = e as { code?: unknown; message?: unknown };
  if (code === '' || sinRespuesta(e) || /Failed to fetch|NetworkError|Load failed|fetch failed/i.test(String(message ?? ''))) return true;
  return !(e instanceof Error) && !code;
}
