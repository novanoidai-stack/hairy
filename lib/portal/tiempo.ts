// Fechas y horas del portal. Siempre en la zona del salon, nunca en la del navegador: una
// clienta de Canarias que reserva en Madrid tiene que ver las 11:00 que va a ver el salon.
//
// El servidor trabaja por salon (`zona_negocio`). Hasta que `portal_info` diga la zona, vale la
// de la Peninsula, que es la de todos los salones de hoy.

export const ZONA_POR_DEFECTO = 'Europe/Madrid';

export type Franja = 'manana' | 'tarde' | 'noche';

// 'YYYY-MM-DD' de un instante, en la zona del salon. en-CA escribe justo ese formato.
export function claveDia(instante: string | Date, zona: string = ZONA_POR_DEFECTO): string {
  const d = typeof instante === 'string' ? new Date(instante) : instante;
  return new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

export function hoyEnSalon(zona: string = ZONA_POR_DEFECTO, ahora: Date = new Date()): string {
  return claveDia(ahora, zona);
}

// Aritmetica de calendario sobre claves, en UTC para que un cambio de hora no salte un dia.
export function sumarDias(clave: string, dias: number): string {
  const [y, m, d] = clave.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + dias)).toISOString().slice(0, 10);
}

function fechaDeClave(clave: string): Date {
  const [y, m, d] = clave.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}

export function diferenciaDias(desde: string, hasta: string): number {
  return Math.round((fechaDeClave(hasta).getTime() - fechaDeClave(desde).getTime()) / 86400000);
}

export function fmtHora(iso: string, loc: string, zona: string = ZONA_POR_DEFECTO): string {
  return new Intl.DateTimeFormat(loc, { timeZone: zona, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
}

export function mayusculaInicial(s: string): string {
  return s ? s.charAt(0).toLocaleUpperCase() + s.slice(1) : s;
}

/** Lo que se pinta cuando no hay foto. Un nombre puede empezar por un emoji: su primera mitad sale como un rombo. */
export function inicial(nombre: string): string {
  return (nombre.match(/[\p{L}\p{N}]/u)?.[0] ?? [...nombre.trim()][0] ?? '').toUpperCase();
}

// «sábado, 7 de noviembre» -> «sábado 7 de noviembre». La coma la pone Intl y en una frase sobra.
export function fmtFechaLarga(iso: string, loc: string, zona: string = ZONA_POR_DEFECTO): string {
  return new Intl.DateTimeFormat(loc, { timeZone: zona, weekday: 'long', day: 'numeric', month: 'long' })
    .format(new Date(iso))
    .replace(',', '');
}

export function fmtDiaClave(clave: string, loc: string, opciones: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(loc, { timeZone: 'UTC', ...opciones }).format(fechaDeClave(clave)).replace('.', '').replace(',', '');
}

// Hora dentro del dia en la zona del salon. Las franjas son las de siempre del portal.
export function franjaDe(iso: string, zona: string = ZONA_POR_DEFECTO): Franja {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: zona, hour: '2-digit', hourCycle: 'h23' }).format(new Date(iso)));
  if (h < 14) return 'manana';
  if (h < 20) return 'tarde';
  return 'noche';
}

// 45 -> «45 min», 60 -> «1 h», 90 -> «1 h 30 min». Con espacios duros: un «2 h» partido en dos
// lineas se lee mal justo en el dato que decide si a la clienta le cuadra la tarde.
export function fmtDuracion(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  if (h === 0) return `${m}\u00a0min`;
  return m === 0 ? `${h}\u00a0h` : `${h}\u00a0h\u00a0${m}\u00a0min`;
}

// Hasta cuando se puede cancelar sin salirse del plazo del servicio.
export function limiteCancelacion(inicioISO: string, horas: number): string {
  return new Date(new Date(inicioISO).getTime() - horas * 3600000).toISOString();
}
