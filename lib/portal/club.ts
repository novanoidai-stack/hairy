// El club de fichas, en lo que no necesita pantalla: como paga la mesa, donde cae la bola, que jugada se
// quedo sin respuesta y como se cuenta cada movimiento.
//
// Aqui no se decide nada que valga fichas. El numero, la carta y el reparto los pone el servidor
// (20261222200000_club_de_fichas.sql). Lo que esta repetido (cuanto paga una casilla, cuanto multiplica una
// carta) sirve para ensenar ANTES lo que se puede ganar: si cambia alli, cambia aqui. club.test.ts lleva las
// mismas cuentas que club_ruleta_paga y club_multiplicador.

import type { MarcaNegocio } from '@/lib/negocio/enlaces';
import { guardarLocal, leerLocal } from './almacen';
import { claveDia, diferenciaDias } from './tiempo';

export interface Gana {
  por_euro: number;
  por_euro_tienda: number;
  por_reservar: number;
  bienvenida: number;
  por_amigo: number;
  amigo_nuevo: number;
  caduca_meses: number;
  vale_dias: number;
  sobres: boolean;
}

export interface Premio {
  id: string;
  nombre: string;
  detalle: string | null;
  tipo: string;
  fichas: number;
  // Veces al mes que lo puede coger la misma persona, y las que lleva.
  por_persona: number;
  llevas: number;
  // Null: sin tope de unidades al mes.
  al_mes: number | null;
  quedan: number | null;
}

export interface Vale {
  id: string;
  nombre: string;
  codigo: string;
  tipo: string;
  origen: string;
  caduca: string;
}

export interface Sobre {
  id: string;
  caduca: string;
}

export interface CartaAlbum {
  id: string;
  nombre: string;
  detalle: string | null;
  imagen: string | null;
  tengo: boolean;
}

export interface CartaSobre {
  id: string;
  tipo: 'fichas' | 'premio' | 'coleccion';
  nombre: string;
  detalle: string | null;
  fichas: number | null;
  imagen: string | null;
}

export interface Movimiento {
  fichas: number;
  motivo: string;
  cuando: string;
  nota: string | null;
}

export type Juego = 'ruleta' | 'cartas';

export interface EstadoMesa {
  // Los que permite el negocio, uno a uno. Nunca viene vacia: sin juegos no hay mesa.
  juegos: Juego[];
  tope_tirada: number;
  tope_numero: number;
  tope_dia: number;
  // Neto de hoy: puede ser negativo.
  ganado_hoy: number;
  en_pruebas: boolean;
  ultimos: number[];
  // «Mayor o menor»: la carta que hay en la mesa y, si hay una mano abierta, su bote.
  carta: number | null;
  bote: number | null;
  racha: number;
  inicial: number | null;
}

export interface ClubPublico extends MarcaNegocio {
  abierto: boolean;
  gana: Gana;
  premios: Premio[];
}

export interface EstadoClub {
  negocio: MarcaNegocio;
  persona: string | null;
  codigo: string;
  saldo: number;
  abierto: boolean;
  caducan: string | null;
  gana: Gana;
  premios: Premio[];
  vales: Vale[];
  sobres: Sobre[];
  coleccion: { cartas: CartaAlbum[]; premio: string | null } | null;
  movimientos: Movimiento[];
  mesa: EstadoMesa | null;
  sin_mesa: 'sin_confirmar' | null;
  // Fichas que acaba de dar la bienvenida. Solo la primera vez que se entra.
  bienvenida: number;
}

// ---------------------------------------------------------------------------
// La ruleta
// ---------------------------------------------------------------------------

/** Lo que hay puesto en el tapete: casilla -> fichas. N0-N36, D1-D3, C1-C3, rojo, negro, par, impar, bajo, alto. */
export type Apuestas = Record<string, number>;

/** El orden de los numeros en una rueda europea, desde el cero y en el sentido del reloj. */
export const RUEDA = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const ROJOS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

export const FICHAS = [5, 10, 25, 50, 100];

export type ColorNumero = 'rojo' | 'negro' | 'verde';

export function colorDe(numero: number): ColorNumero {
  if (numero === 0) return 'verde';
  return ROJOS.has(numero) ? 'rojo' : 'negro';
}

/** Por cuanto se multiplica lo puesto en una casilla si sale ese numero. Incluye lo apostado. */
export function paga(casilla: string, numero: number): number {
  const cual = Number(casilla.slice(1));
  if (/^N\d+$/.test(casilla)) return cual === numero ? 36 : 0;
  // El cero es de la casa.
  if (numero === 0) return 0;
  if (/^D[1-3]$/.test(casilla)) return Math.ceil(numero / 12) === cual ? 3 : 0;
  if (/^C[1-3]$/.test(casilla)) return ((numero - 1) % 3) + 1 === cual ? 3 : 0;
  const sale: Record<string, boolean> = {
    rojo: ROJOS.has(numero), negro: !ROJOS.has(numero), par: numero % 2 === 0, impar: numero % 2 === 1, bajo: numero <= 18, alto: numero >= 19,
  };
  return sale[casilla] ? 2 : 0;
}

export function totalDe(apuestas: Apuestas): number {
  return Object.values(apuestas).reduce((suma, v) => suma + v, 0);
}

export function premioDe(apuestas: Apuestas, numero: number): number {
  return Object.entries(apuestas).reduce((suma, [casilla, v]) => suma + v * paga(casilla, numero), 0);
}

/** Lo mas que puede devolver la mesa con lo que hay puesto: el mejor de los 37 numeros. */
export function maximoPosible(apuestas: Apuestas): number {
  return Math.max(...RUEDA.map((numero) => premioDe(apuestas, numero)));
}

/** Las casillas que se iluminan al salir un numero. */
export function casillasGanadoras(numero: number): string[] {
  const fuera = ['D1', 'D2', 'D3', 'C1', 'C2', 'C3', 'rojo', 'negro', 'par', 'impar', 'bajo', 'alto'];
  return [`N${numero}`, ...fuera.filter((c) => paga(c, numero) > 0)];
}

type Topes = Pick<EstadoMesa, 'tope_tirada' | 'tope_numero' | 'tope_dia' | 'ganado_hoy'>;
export type Freno = 'tope_dia' | 'saldo' | 'tope_numero' | 'tope_tirada';

/** Por que no se puede poner esa ficha ahi. Null: se puede. Lo mismo que dira el servidor, pero antes de girar. */
export function frenoAlPoner(apuestas: Apuestas, casilla: string, valor: number, saldo: number, mesa: Topes): Freno | null {
  return frenoDe({ ...apuestas, [casilla]: (apuestas[casilla] ?? 0) + valor }, saldo, mesa);
}

/** Por que no se puede girar con eso puesto (para «repetir la ultima» un saldo o un tope pueden haber cambiado). */
export function frenoDe(apuestas: Apuestas, saldo: number, mesa: Topes): Freno | null {
  const total = totalDe(apuestas);
  if (mesa.ganado_hoy >= mesa.tope_dia) return 'tope_dia';
  if (total > saldo) return 'saldo';
  if (Object.entries(apuestas).some(([c, v]) => c.startsWith('N') && v > mesa.tope_numero)) return 'tope_numero';
  if (total > mesa.tope_tirada) return 'tope_tirada';
  return null;
}

// ---------------------------------------------------------------------------
// Donde cae la bola
// ---------------------------------------------------------------------------

const PASO = 360 / RUEDA.length;

/** Grados, desde arriba y en el sentido del reloj, a los que esta un numero con la rueda sin girar. */
export function anguloDe(numero: number): number {
  return RUEDA.indexOf(numero) * PASO;
}

export interface Postura {
  // Grados de la rueda y de la bola, y a que distancia del centro va la bola (la rueda mide 100 de radio).
  rueda: number;
  bola: number;
  radio: number;
}

export const EN_LA_PISTA = 88;
export const EN_EL_HUECO = 62;

// Grados por milisegundo mientras se espera al servidor: la rueda para un lado y la bola para el otro.
const VEL_RUEDA = 0.2;
const VEL_BOLA = 0.62;

/** La espera: vueltas sin fin hasta que se sabe el numero. */
export function enEspera(desde: Postura, ms: number): Postura {
  return { rueda: desde.rueda + VEL_RUEDA * ms, bola: desde.bola - VEL_BOLA * ms, radio: EN_LA_PISTA };
}

const DURACION_GIRO = 5600;
const CAE = 0.72;
// La bola toca tres veces antes de quedarse: cuantos huecos le faltan al empezar cada salto y cuanto sube.
const SALTOS = [
  { hasta: 0.4, de: 2.6, a: 0.75, alto: 12 },
  { hasta: 0.68, de: 0.75, a: -0.16, alto: 5 },
  { hasta: 0.86, de: -0.16, a: 0, alto: 1.6 },
];

const resto = (a: number, b: number) => ((a % b) + b) % b;

export interface Giro {
  duracion: number;
  // Cuando golpea la bola, para que suene a la vez que se ve. `fuerza` va de 0 a 1.
  golpes: { ms: number; fuerza: number }[];
  en(ms: number): Postura;
}

/**
 * El final del giro, desde como esten la rueda y la bola hasta el numero que ha dicho el servidor. Empieza a la
 * velocidad de la espera, asi que no se nota el momento en que llega la respuesta.
 */
export function trazarGiro(numero: number, desde: Postura): Giro {
  const destino = anguloDe(numero);
  const caida = DURACION_GIRO * CAE;
  const rueda = (ms: number) => {
    const u = Math.min(1, ms / DURACION_GIRO);
    return desde.rueda + VEL_RUEDA * DURACION_GIRO * (u - (u * u) / 2);
  };
  // La bola tiene que llegar justo al hueco: se le suma o se le quita menos de media vuelta de las que daria sola.
  const alCaer = rueda(caida) + destino + SALTOS[0].de * PASO;
  const sola = (VEL_BOLA * caida) / 2;
  const recorre = sola + resto(desde.bola - sola - alCaer + 180, 360) - 180;
  // Las vueltas enteras que lleva de mas o de menos: sin ellas el angulo daria un salto al caer.
  const enElHueco = destino + desde.bola - recorre - alCaer;

  return {
    duracion: DURACION_GIRO,
    golpes: [0, ...SALTOS.map((s) => s.hasta)].map((v, i) => ({ ms: caida + v * (DURACION_GIRO - caida), fuerza: [1, 0.7, 0.4, 0.2][i] })),
    en: (ms) => {
      const w = rueda(ms);
      if (ms < caida) {
        const q = ms / caida;
        const baja = q < 0.6 ? 0 : (q - 0.6) / 0.4;
        return {
          rueda: w,
          bola: desde.bola - recorre * (1 - (1 - q) ** 2),
          radio: EN_LA_PISTA - (EN_LA_PISTA - EN_EL_HUECO) * baja * baja * (3 - 2 * baja) + Math.sin(baja * Math.PI * 4) * 1.4 * (1 - baja),
        };
      }
      const v = (ms - caida) / (DURACION_GIRO - caida);
      const i = SALTOS.findIndex((s) => v < s.hasta);
      if (i === -1) return { rueda: w, bola: w + enElHueco, radio: EN_EL_HUECO };
      const s = SALTOS[i];
      const x = (v - (i ? SALTOS[i - 1].hasta : 0)) / (s.hasta - (i ? SALTOS[i - 1].hasta : 0));
      return { rueda: w, bola: w + enElHueco + (s.de + (s.a - s.de) * x) * PASO, radio: EN_EL_HUECO + s.alto * 4 * x * (1 - x) };
    },
  };
}

// ---------------------------------------------------------------------------
// Mayor o menor
// ---------------------------------------------------------------------------

export type Direccion = 'mayor' | 'menor';
export const CARTAS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const ACIERTOS_MAX = 5;

// En centesimas, para no arrastrar los errores de los decimales: 0,96 x 13 = 12,48.
function centesimas(carta: number, dir: Direccion): number {
  const buenas = dir === 'mayor' ? CARTAS.length - carta : carta - 1;
  return buenas > 0 ? Math.floor(1248 / buenas) : 0;
}

/** Por cuanto se multiplica el bote al acertar. Cero: no hay carta que cumpla. */
export function multiplicador(carta: number, dir: Direccion): number {
  return centesimas(carta, dir) / 100;
}

/** El bote que queda si se acierta. */
export function boteSiAcierta(bote: number, carta: number, dir: Direccion, tope: number): number {
  return Math.min(Math.floor((bote * centesimas(carta, dir)) / 100), tope);
}

// ---------------------------------------------------------------------------
// El mostrador
// ---------------------------------------------------------------------------

export type EstadoPremio = 'puede' | 'llevado' | 'agotado' | 'faltan';

/** Que le pasa a esta persona con este premio. Primero lo que no se arregla juntando fichas. */
export function estadoPremio(p: Premio, saldo: number): EstadoPremio {
  if (p.llevas >= p.por_persona) return 'llevado';
  if (p.quedan !== null && p.quedan <= 0) return 'agotado';
  return saldo < p.fichas ? 'faltan' : 'puede';
}

/** El siguiente premio que se puede alcanzar juntando mas. Null: ya le llega para todos los que quedan. */
export function proximoPremio(premios: Premio[], saldo: number): Premio | null {
  const lejos = premios.filter((p) => estadoPremio(p, saldo) === 'faltan');
  return lejos.reduce<Premio | null>((cerca, p) => (!cerca || p.fichas < cerca.fichas ? p : cerca), null);
}

// ---------------------------------------------------------------------------
// Las partes de la pagina y los movimientos
// ---------------------------------------------------------------------------

export type Pestana = 'inicio' | 'mesa' | 'sobres' | 'premios';

/** El negocio da sobres, o esta persona tiene alguno: los del equipo los reciben antes, para probarlos. */
export const haySobres = (e: EstadoClub): boolean => e.gana.sobres || e.sobres.length > 0;

/** Solo lo que existe para esta persona. A quien no se ha confirmado como adulto la mesa le dice que hacer. */
export function pestanasDe(e: EstadoClub): Pestana[] {
  // La coleccion llega aunque no se den sobres, y sin ellos no hay forma de llenarla: queda para quien ya tiene alguna.
  const sobres = haySobres(e) || e.coleccion?.cartas.some((c) => c.tengo);
  return [
    'inicio' as const,
    ...(e.mesa || e.sin_mesa ? (['mesa'] as const) : []),
    ...(sobres ? (['sobres'] as const) : []),
    ...(e.premios.length ? (['premios'] as const) : []),
  ];
}

const MOTIVOS = ['cobro', 'tienda', 'reserva', 'bienvenida', 'amigo', 'amigo_nuevo', 'codigo', 'mesa', 'cartas', 'sobre', 'canje', 'canje_devuelto', 'caducidad', 'anulacion', 'ajuste', 'fusion'] as const;
type Motivo = (typeof MOTIVOS)[number];
export type ClaveMovimiento = `mov_${Motivo}`;

export interface LineaMovimiento {
  clave: ClaveMovimiento;
  nota: string | null;
  fichas: number;
  cuando: string;
  // Jugadas seguidas que van en la misma linea.
  veces: number;
}

const DE_LA_MESA = new Set(['mesa', 'cartas']);

/**
 * Los movimientos como se los contaria una persona a otra. Una tarde en la mesa son veinte apuntes que solo
 * dicen algo juntos: las jugadas seguidas del mismo juego y dia van en una linea, con lo que han dejado.
 */
export function lineasDe(movimientos: Movimiento[]): LineaMovimiento[] {
  const lineas: LineaMovimiento[] = [];
  for (const m of movimientos) {
    const motivo = (MOTIVOS as readonly string[]).includes(m.motivo) ? (m.motivo as Motivo) : 'ajuste';
    const clave: ClaveMovimiento = `mov_${motivo}`;
    const previa = lineas[lineas.length - 1];
    if (previa && previa.clave === clave && DE_LA_MESA.has(motivo) && claveDia(previa.cuando) === claveDia(m.cuando)) {
      previa.fichas += m.fichas;
      previa.veces += 1;
    } else {
      lineas.push({ clave, nota: m.nota, fichas: m.fichas, cuando: m.cuando, veces: 1 });
    }
  }
  return lineas;
}

/** Los dias de calendario que faltan, en el reloj del local: 0 es hoy. */
export function diasHasta(iso: string, ahora: Date = new Date()): number {
  return diferenciaDias(claveDia(ahora), claveDia(iso));
}

// ---------------------------------------------------------------------------
// La jugada que se quedo sin respuesta
// ---------------------------------------------------------------------------

/** Lo que se ha pedido y todavia no ha contestado nadie. Repetirlo con la misma clave no lo hace dos veces. */
export type Pendiente =
  | { tipo: 'ruleta'; clave: string; apuestas: Apuestas }
  | { tipo: 'cartas'; clave: string; accion: Direccion | 'plantar'; apuesta: number }
  | { tipo: 'canje'; clave: string; premio: string }
  // Un sobre no lleva clave: su propio id dice si ya se ha abierto.
  | { tipo: 'sobre'; sobre: string };

interface Guardado {
  // El codigo de invitar de la persona: en el movil de una casa puede entrar otra con su enlace.
  de: string;
  cuando: number;
  jugada: Pendiente;
}

// Pasado este rato no se repite: si no llego a salir, nadie espera ya que se juegue sola. Y si llego, el
// saldo y los movimientos ya lo cuentan.
const VIDA_PENDIENTE_MS = 10 * 60_000;

export function pendienteVivo(guardado: unknown, de: string, ahora: number): Pendiente | null {
  const g = guardado as Partial<Guardado> | null;
  if (!g || g.de !== de || typeof g.cuando !== 'number' || !g.jugada) return null;
  const edad = ahora - g.cuando;
  return edad >= 0 && edad < VIDA_PENDIENTE_MS ? g.jugada : null;
}

const memoria = (slug: string) => `club-jugada:${slug}`;

export function leerPendiente(slug: string, de: string, ahora = Date.now()): Pendiente | null {
  return pendienteVivo(leerLocal(memoria(slug)), de, ahora);
}

export function guardarPendiente(slug: string, de: string, jugada: Pendiente, ahora = Date.now()): void {
  guardarLocal(memoria(slug), { de, cuando: ahora, jugada } satisfies Guardado);
}

export function olvidarPendiente(slug: string): void {
  guardarLocal(memoria(slug), null);
}

/** La clave de una jugada: la que hace que repetirla no la cobre dos veces. */
export function nuevaClave(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // randomUUID solo existe en paginas seguras y en navegadores de 2022 en adelante.
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}
