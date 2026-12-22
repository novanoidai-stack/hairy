// El club, en palabras: de donde sale cada ficha, cuando caduca algo y que ha fallado. Puro.
import { contar } from '../dinero.ts';
import type { AjustesClub, MovimientoClub } from './tipos.ts';

const MOTIVOS: Record<string, string> = {
  cobro: 'Por su visita',
  tienda: 'Por lo que compró',
  reserva: 'Por reservar por internet',
  bienvenida: 'De bienvenida',
  amigo: 'Vino alguien a quien invitó',
  amigo_nuevo: 'Vino con una invitación',
  codigo: 'Por un código del directo',
  mesa: 'En la ruleta',
  cartas: 'En el mayor o menor',
  sobre: 'En un sobre',
  caducidad: 'Caducaron',
  anulacion: 'Se anuló un cobro',
  fusion: 'De su ficha duplicada',
};

export function textoMovimiento(m: MovimientoClub): string {
  if (m.motivo === 'canje') return m.nota ? `Cambió por «${m.nota}»` : 'Cambió por un premio';
  if (m.motivo === 'canje_devuelto') return m.nota ? `Devueltas de «${m.nota}»` : 'Devueltas de un vale';
  if (m.motivo === 'ajuste') return m.nota ?? 'A mano';
  return MOTIVOS[m.motivo] ?? 'Otro motivo';
}

export const fichas = (n: number) => contar(n, 'ficha');
export const contarSobres = (n: number) => contar(n, 'sobre');

/** Para mandarselo por WhatsApp a su duena. */
export const mensajeDelEnlace = (enlace: string) => `Este es tu enlace del club. Guárdalo, es solo tuyo: ${enlace}`;

const DIA_MS = 86_400_000;
const aMedianoche = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** «hoy», «mañana» o «el 3 de enero» (con el ano si no es este). */
export function cuando(iso: string, ahora = new Date()): string {
  const d = new Date(iso);
  const dias = Math.round((aMedianoche(d) - aMedianoche(ahora)) / DIA_MS);
  if (dias === 0) return 'hoy';
  if (dias === 1) return 'mañana';
  return `el ${d.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', ...(d.getFullYear() === ahora.getFullYear() ? {} : { year: 'numeric' }) })}`;
}

/** Lo que le queda a un codigo del directo. Null si ya se ha cerrado. */
export function loQueQueda(hasta: string, ahora = new Date()): string | null {
  const minutos = Math.ceil((new Date(hasta).getTime() - ahora.getTime()) / 60_000);
  if (minutos <= 0) return null;
  if (minutos < 60) return `${minutos === 1 ? 'Queda' : 'Quedan'} ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 48) return `${horas === 1 ? 'Queda' : 'Quedan'} ${horas} h${horas < 4 && minutos % 60 ? ` ${minutos % 60} min` : ''}`;
  return `Quedan ${Math.floor(horas / 24)} días`;
}

/** Entre que valores acepta cada ajuste la base de datos: fuera de ellos contesta con un error sin explicar. */
export const LIMITES: { [k in keyof AjustesClub]?: [min: number, max: number] } = {
  por_euro: [0, 100], por_euro_tienda: [0, 100], por_reservar: [0, 500], bienvenida: [0, 1000], por_amigo: [0, 2000],
  amigo_nuevo: [0, 2000], caduca_meses: [1, 36], vale_dias: [7, 180], tope_tirada: [5, 1000], tope_numero: [5, 1000],
  tope_dia: [50, 100_000], sobre_dias: [7, 365],
};

const COMUNES: Record<string, string> = {
  club: 'El club de este negocio está apagado. Escríbenos y lo miramos.',
  sin_perfil: 'Tu usuario no tiene un negocio asignado.',
  solo_gestor: 'Esto lo hace quien lleva el negocio.',
  cliente: 'Esa persona ya no está en tu cartera.',
};

const FRASES = {
  premio: {
    nombre: 'Ponle un nombre de hasta 60 letras.',
    fichas: 'Cuesta entre 1 y 100.000 fichas.',
    importe: 'Escribe cuántos euros descuenta.',
    servicio: 'Ese servicio ya no está en tu catálogo.',
    producto: 'Ese producto ya no está en tu stock.',
    premio: 'Ese premio ya no existe.',
    demasiados: 'Caben 60 premios. Quita alguno para poner otro.',
  },
  carta: {
    nombre: 'Ponle un nombre de hasta 40 letras.',
    tipo: 'Elige qué es la carta.',
    fichas: 'Da entre 1 y 5.000 fichas.',
    premio: 'Elige qué premio da.',
    carta: 'Esa carta ya no existe.',
    demasiados: 'Caben 60 cartas. Quita alguna para poner otra.',
  },
  ajustes: {
    premio: 'Ese premio ya no existe. Elige otro.',
    mesa_sin_permiso: 'La mesa aún no se puede abrir. Escríbenos y te decimos qué hace falta.',
    sin_cartas: 'Para encender los sobres pon antes una carta que no sea un premio.',
  },
  codigo: {
    codigo: 'Entre 3 y 16 letras o números.',
    fichas: 'Entre 1 y 500 fichas.',
    horas: 'Entre 1 hora y 30 días.',
    repetido: 'Ese texto ya se ha usado. Pon otro.',
  },
  socio: {
    fichas: 'Entre 1 y 5.000 fichas.',
    motivo: 'Escribe el motivo: queda apuntado en su ficha.',
    saldo: 'No tiene tantas fichas.',
    casa_llena: 'Ya hay 15 personas de la casa. Quita a alguna antes.',
  },
} satisfies Record<string, Record<string, string>>;

export type CosaDelClub = keyof typeof FRASES;

/** El `error` que devuelve una funcion del club, en una frase que dice que hacer. */
export function fraseDeError(cosa: CosaDelClub, codigo: string): string {
  return (FRASES[cosa] as Record<string, string>)[codigo] ?? COMUNES[codigo] ?? 'No se ha podido guardar. Prueba otra vez.';
}
