// Lo que comparten las partes del club por dentro. Lo prepara Dentro.tsx.

import { createContext, useContext } from 'react';
import type { MarcaNegocio } from '@/lib/negocio/enlaces';
import type { EstadoClub, Pestana } from '@/lib/portal/club';
import type { TClub } from '@/lib/portal/textos/club';

/** Lo que se puede ensenar fuera. Nunca lleva el codigo de un vale. */
export type Logro =
  | { que: 'fichas'; cuantas: number }
  | { que: 'canje'; nombre: string }
  | { que: 'premio'; nombre: string; detalle: string | null }
  | { que: 'carta'; nombre: string; imagen: string | null }
  | { que: 'coleccion'; premio: string };

export interface Club {
  slug: string;
  propio: boolean;
  llave: string;
  marca: MarcaNegocio;
  estado: EstadoClub;
  // El saldo que se ve: sin las fichas que estan puestas en el tapete.
  saldo: number;
  t: TClub;
  loc: string;
  n(x: number): string;
  // La persona ha pedido menos movimiento: todo funciona igual, sin espectaculo.
  quieto: boolean;
  // Sube al volver la conexion o la pagina: quien tenga una jugada sin respuesta la vuelve a mirar.
  reanudar: number;
  cambiar(parte: Partial<EstadoClub>): void;
  retener(fichas: number): void;
  avisar(texto: string): void;
  ir(p: Pestana): void;
  refrescar(): Promise<void>;
  /** Una jugada a la vez. False: ya hay otra en marcha. */
  empezar(): boolean;
  acabar(): void;
  /** Quita el club de este movil. Para volver hace falta el enlace. */
  salir(): void;
  compartir(logro: Logro): void;
}

export const ContextoClub = createContext<Club | null>(null);

export function useClub(): Club {
  const club = useContext(ContextoClub);
  if (!club) throw new Error('useClub fuera del club');
  return club;
}
