// Con que frecuencia sale cada carta y cuanto pueden costar los sobres. Un peso no le dice nada a nadie: con
// cinco cartas de peso 30, 15, 8, 6 y 4 sale premio en seis de cada diez sobres, y eso no se ve mirandolos.
//
// La cuenta copia como reparte el servidor (club_abrir_sobre y club_cartas_en_juego): tres cartas, cada una
// por su peso, con repeticion, y en cuanto sale un premio las siguientes ya no pueden serlo (si no hay otra
// cosa, el sobre se queda con esa). No cuenta lo que ya ha salido este mes: es lo que pasa con lo que hay
// puesto, no lo de hoy.
import { formatNumero } from '../dinero.ts';
import type { CartaClub, PremioClub } from './tipos.ts';

const CARTAS_POR_SOBRE = 3;
export const PESO_MAXIMO = 1000;

const esPremio = (c: CartaClub) => c.tipo === 'premio';
const sumaPesos = (cartas: readonly CartaClub[]) => cartas.reduce((s, c) => s + c.peso, 0);

/** Puestas, con peso y con alguna que dar al mes. Un premio retirado del mostrador sigue saliendo. */
function enJuego(cartas: readonly CartaClub[], premios: readonly PremioClub[]): CartaClub[] {
  return cartas.filter((c) => {
    if (!c.activo || c.peso <= 0 || c.al_mes === 0) return false;
    return !esPremio(c) || premios.some((p) => p.id === c.premio_id && p.al_mes !== 0);
  });
}

/** Hay alguna que no es un premio. Sin ninguna, todos los sobres traen uno. */
export function algunaSinPremio(cartas: readonly CartaClub[], premios: readonly PremioClub[]): boolean {
  return enJuego(cartas, premios).some((c) => !esPremio(c));
}

/** Probabilidad de que un sobre traiga un premio. Nunca trae mas de uno. */
export function conPremio(cartas: readonly CartaClub[], premios: readonly PremioClub[]): number {
  const juego = enJuego(cartas, premios);
  const total = sumaPesos(juego);
  const resto = sumaPesos(juego.filter((c) => !esPremio(c)));
  return total > 0 ? 1 - (resto / total) ** CARTAS_POR_SOBRE : 0;
}

/** Probabilidad de que cada carta salga al menos una vez en un sobre. La que no puede salir, 0. */
export function probabilidades(cartas: readonly CartaClub[], premios: readonly PremioClub[]): Map<string, number> {
  const juego = enJuego(cartas, premios);
  const total = sumaPesos(juego);
  const dePremio = sumaPesos(juego.filter(esPremio));
  const resto = total - dePremio;
  const salida = new Map(cartas.map((c) => [c.id, 0]));
  for (const c of juego) {
    if (esPremio(c)) {
      salida.set(c.id, (c.peso / dePremio) * conPremio(cartas, premios));
      continue;
    }
    // Se cuenta al reves: que no salga en ninguna, con el premio en la primera, la segunda, la tercera o nunca.
    const otras = resto - c.peso;
    let nunca = (otras / total) ** CARTAS_POR_SOBRE;
    for (let j = 1; j <= CARTAS_POR_SOBRE; j++) {
      nunca += (otras / total) ** (j - 1) * (dePremio / total) * (otras / resto) ** (CARTAS_POR_SOBRE - j);
    }
    salida.set(c.id, 1 - nunca);
  }
  return salida;
}

/** «1 de cada 12 sobres». Con mas de cuatro de cada diez, en decimas: «6 de cada 10 sobres». */
export function deCada(p: number): string {
  if (p >= 0.995) return 'todos los sobres';
  if (p >= 0.95) return 'casi todos los sobres';
  if (p >= 0.4 && Math.abs(p - 0.5) >= 0.05) return `${Math.round(p * 10)} de cada 10 sobres`;
  return `1 de cada ${formatNumero(Math.round(1 / p))} sobres`;
}

/**
 * Lo mas que pueden costar al mes los premios que salen en los sobres. De un premio salen como mucho los que
 * dejen los topes de sus cartas y el suyo, que comparte con el mostrador. Sin ninguno de los dos no hay
 * maximo, y sin su coste no se puede sumar: los dos se devuelven aparte para decirlo.
 */
export function topeDeLosSobres(cartas: readonly CartaClub[], premios: readonly PremioClub[]) {
  const juego = enJuego(cartas, premios);
  const salida = { cents: 0, sinTope: [] as PremioClub[], sinCoste: [] as PremioClub[] };
  for (const p of premios) {
    const suyas = juego.filter((c) => esPremio(c) && c.premio_id === p.id);
    if (suyas.length === 0) continue;
    const tope = Math.min(p.al_mes ?? Infinity, suyas.reduce((s, c) => s + (c.al_mes ?? Infinity), 0));
    if (tope === Infinity) salida.sinTope.push(p);
    else if (p.coste_cents === 0) salida.sinCoste.push(p);
    else salida.cents += tope * p.coste_cents;
  }
  return salida;
}

export interface Frecuencia {
  /** La que sale de verdad con ese peso: los pesos son enteros y no siempre clavan la que se busca. */
  p: number;
  peso: number;
  /** Por cuanto hay que multiplicar el peso de todas las demas. 1: se quedan como estan. */
  escala: number;
}

const OBJETIVOS = [0.9, 0.7, 1 / 2, 1 / 3, 1 / 5, 1 / 10, 1 / 20, 1 / 50, 1 / 100, 1 / 200];
// Con un error de un tres por ciento no hace falta tocar las demas. Con mas de un cuarto ya es otra cifra.
const CLAVADA = 0.03;
const CERCA = 0.25;

/**
 * Lo que se puede elegir para una carta: cada cuantos sobres sale, y con que peso se consigue sin tocar la
 * relacion entre las demas. Con pesos pequenos no hay entero que de «1 de cada 100»: entonces se agrandan
 * todos por igual. Vacia mientras todas las demas sean premios: la que no lo es sale siempre, y cada cuanto
 * sale un premio lo decidira la primera que no lo sea.
 */
export function frecuencias(cartas: readonly CartaClub[], premios: readonly PremioClub[], carta: CartaClub): Frecuencia[] {
  const otras = cartas.filter((c) => c.id !== carta.id);
  if (!algunaSinPremio(otras, premios)) return [];
  // Agrandadas todo lo que cabe es cuando mas fino se puede elegir.
  const escalas = [1, Math.floor(PESO_MAXIMO / Math.max(...otras.map((c) => c.peso)))];

  const con = (escala: number) => {
    const resto = otras.map((c) => ({ ...c, peso: c.peso * escala }));
    return (peso: number) => probabilidades([...resto, { ...carta, activo: true, al_mes: null, peso }], premios).get(carta.id) ?? 0;
  };

  const lista: Frecuencia[] = [];
  for (const objetivo of OBJETIVOS) {
    let mejor: Frecuencia | null = null;
    let error = CERCA;
    for (const escala of escalas) {
      const sale = con(escala);
      // A mas peso, mas sale: se busca por mitades el primero que llega.
      let bajo = 1;
      let alto = PESO_MAXIMO;
      while (bajo < alto) {
        const medio = (bajo + alto) >> 1;
        if (sale(medio) < objetivo) bajo = medio + 1; else alto = medio;
      }
      const peso = bajo > 1 && objetivo - sale(bajo - 1) < sale(bajo) - objetivo ? bajo - 1 : bajo;
      const p = sale(peso);
      const suError = Math.abs(p / objetivo - 1);
      if (suError < error) { mejor = { p, peso, escala }; error = suError; }
      if (error <= CLAVADA) break;
    }
    if (mejor && mejor.p !== lista.at(-1)?.p) lista.push(mejor);
  }
  return lista;
}
