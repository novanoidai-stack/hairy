// Lo que el club le pide al servidor. Cada llamada devuelve lo suyo o { error }, que es como dice que no.

import type { Apuestas, CartaSobre, ClubPublico, EstadoClub, PendienteDe, Premio, Vale } from '@/lib/portal/club';
import type { ClaveClub } from '@/lib/portal/textos/club';
import { ErrorPortal, escribir, leer } from '@/lib/portal/red';

export interface Negativa {
  error: string;
  saldo?: number;
  // Un codigo ya usado: las fichas que dio.
  fichas?: number;
  // Una carta jugada contra una mesa que ya no es la que se veia: la que hay ahora.
  carta?: number;
  bote?: number | null;
  racha?: number;
}
export type Respuesta<T> = T | Negativa;

export function esNegativa<T>(r: Respuesta<T>): r is Negativa {
  return typeof r === 'object' && r !== null && 'error' in r;
}

export interface Tirada {
  numero: number;
  apuesta: number;
  // Lo que devuelve la mesa, con lo apostado dentro.
  premio: number;
  saldo: number;
  ganado_hoy: number;
}

export interface JugadaCarta {
  antes: number;
  carta: number;
  bien?: boolean;
  empate?: boolean;
  pierde?: number;
  cobra?: number;
  aciertos?: number;
  bote: number | null;
  racha: number;
  ganado_hoy: number;
  saldo: number;
}

export interface SobreAbierto {
  cartas: CartaSobre[];
  vales: Vale[];
  saldo: number;
  coleccion_completa?: boolean;
  repetido?: boolean;
}

export const verClub = (slug: string) => leer<ClubPublico | null>('club_publico', { p_slug: slug });
export const entrar = (llave: string) => leer<Respuesta<EstadoClub>>('club_entrar', { p_llave: llave });

export const girar = (llave: string, apuestas: Apuestas, clave: string) =>
  escribir<Respuesta<Tirada>>('club_girar', { p_llave: llave, p_apuestas: apuestas, p_clave: clave });
/** Con la carta y el bote que se estan viendo: si en otro movil se ha jugado, el servidor no la hace y dice que hay. */
export const jugarCarta = (llave: string, { accion, apuesta, clave, carta, bote }: PendienteDe<'cartas'>) =>
  escribir<Respuesta<JugadaCarta>>('club_jugar_carta', { p_llave: llave, p_accion: accion, p_apuesta: apuesta, p_clave: clave, p_carta: carta, p_bote: bote });
/** La primera carta de alguien que nunca ha jugado: hasta que se pide no hay ninguna en la mesa. */
export const verCarta = (llave: string, clave: string) =>
  leer<Respuesta<{ carta: number; bote: number | null; racha: number; saldo: number }>>('club_jugar_carta', { p_llave: llave, p_accion: 'ver', p_apuesta: 0, p_clave: clave });
export const canjear = (llave: string, premio: string, clave: string) =>
  escribir<Respuesta<{ vale: Vale; saldo: number; premios: Premio[] }>>('club_canjear', { p_llave: llave, p_premio_id: premio, p_clave: clave });
export const abrirSobre = (llave: string, sobre: string) =>
  escribir<Respuesta<SobreAbierto>>('club_abrir_sobre', { p_llave: llave, p_sobre_id: sobre });
export const usarCodigo = (llave: string, codigo: string) =>
  escribir<Respuesta<{ fichas: number; saldo: number }>>('club_usar_codigo', { p_llave: llave, p_codigo: codigo });

/** El movil no tiene conexion, o la ha perdido a la mitad. */
export const esDeRed = (e: unknown) => e instanceof ErrorPortal && e.deRed;

/** No ha llegado respuesta, o la ha dado un intermediario: puede haberse hecho igualmente. */
export const sinRespuesta = (e: unknown) => e instanceof ErrorPortal && e.sinRespuesta;

/** Que se dice de una llamada que ha fallado: mirar el wifi solo sirve si el fallo es de la conexion. */
export const fraseDe = (e: unknown): ClaveClub => (esDeRed(e) ? 'sin_red_texto' : sinRespuesta(e) ? 'averia_texto' : 'fallo');

const PAUSAS_MS = [1200, 2500, 5000];
const PACIENCIA_MS = 25_000;

/**
 * Repite la misma llamada mientras no llegue respuesta. Solo para lo que lleva clave (o el id de un sobre):
 * repetirlo no lo hace dos veces. Null: no hay manera, y la jugada queda apuntada para cuando vuelva la red.
 */
export async function insistir<T>(pedir: () => Promise<T>, alFallar: () => void): Promise<T | null> {
  const empieza = Date.now();
  for (let i = 0; ; i++) {
    try {
      return await pedir();
    } catch (e) {
      if (!sinRespuesta(e)) throw e;
      if (i === PAUSAS_MS.length || Date.now() - empieza > PACIENCIA_MS) return null;
      alFallar();
      await new Promise((listo) => setTimeout(listo, PAUSAS_MS[i]));
    }
  }
}
