// Fechas y horas tal como se dicen en un mostrador: "mañana", "el viernes", "a las 5 y media".
// Funciones puras: las usan las ordenes y el buscador.

export interface HoraDicha { h: number; m: number; ambigua: boolean }

const NUMEROS: Record<string, number> = {
  una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
};
const H = '(\\d{1,2}|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce)';
// hora, minutos, "y media", "menos cuarto", franja del dia, am/pm. Seis grupos: ver leerHora.
export const HORA = `${H}(?:[:.h](\\d{2}))?(?:\\s*(?:h|hs|horas)\\b)?(?:\\s+y\\s+(media|cuarto|\\d{1,2}))?(?:\\s+menos\\s+(cuarto|\\d{1,2}))?(?:\\s+de\\s+la\\s+(manana|tarde|noche)|\\s*(am|pm)\\b)?`;
export const GRUPOS_HORA = 6;

export function leerHora(g: (string | undefined)[]): HoraDicha | null {
  const base = g[0] ?? '';
  let h = NUMEROS[base] ?? Number(base);
  if (!Number.isFinite(h) || h > 24) return null;
  let m = g[1] ? Number(g[1]) : 0;
  if (g[2]) m = g[2] === 'media' ? 30 : g[2] === 'cuarto' ? 15 : Number(g[2]);
  if (g[3]) {
    m = 60 - (g[3] === 'cuarto' ? 15 : Number(g[3]));
    h -= 1;
  }
  if (m < 0 || m > 59) return null;
  const franja = g[4] ?? g[5];
  let ambigua = h >= 1 && h <= 12 && !g[1];
  if (g[1] && h >= 1 && h <= 7) ambigua = true;
  if (franja === 'tarde' || franja === 'noche' || franja === 'pm') { if (h < 12) h += 12; ambigua = false; }
  if (franja === 'manana' || franja === 'am') ambigua = false;
  return { h, m, ambigua };
}

// Un salon no abre a las cinco de la madrugada: "a las 5" son las 17:00. Por encima, hora tal cual.
export function hora24(hd: HoraDicha, despuesDe?: { h: number; m: number }): { h: number; m: number } {
  let h = hd.h;
  if (hd.ambigua && h >= 1 && h <= 7) h += 12;
  if (despuesDe && hd.ambigua && h < 12 && h * 60 + hd.m <= despuesDe.h * 60 + despuesDe.m) h += 12;
  return { h, m: hd.m };
}

const DIAS: Record<string, number> = { domingo: 0, lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6 };
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export function dia0(d: Date): Date { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
function masDias(d: Date, n: number): Date { const r = dia0(d); r.setDate(r.getDate() + n); return r; }

// Devuelve la fecha dicha y el texto sin ella. Hay que llamarla ya sin horas: si no, el "mañana" de
// "las 9 de la mañana" se leeria como el dia de despues.
export function leerFecha(n: string, hoy: Date): { fecha: Date; resto: string } | null {
  const quita = (m: RegExpExecArray) => `${n.slice(0, m.index)} ${n.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').trim();
  let m = /\bpasado manana\b/.exec(n);
  if (m) return { fecha: masDias(hoy, 2), resto: quita(m) };
  m = /\b(para )?manana\b/.exec(n);
  if (m) return { fecha: masDias(hoy, 1), resto: quita(m) };
  m = /\b(para )?hoy\b/.exec(n);
  if (m) return { fecha: dia0(hoy), resto: quita(m) };
  m = /\b(?:al |el |este |para el |proximo )?(lunes|martes|miercoles|jueves|viernes|sabado|domingo)(?: que viene| proximo)?\b/.exec(n);
  if (m) {
    const salto = ((DIAS[m[1]] - hoy.getDay() + 7) % 7) || 7;
    return { fecha: masDias(hoy, salto), resto: quita(m) };
  }
  m = new RegExp(`\\b(?:el |al |dia )?(\\d{1,2}) de (${MESES.join('|')})\\b`).exec(n);
  if (m) {
    const mes = MESES.indexOf(m[2]);
    let d = new Date(hoy.getFullYear(), mes, Number(m[1]));
    if (d < dia0(hoy)) d = new Date(hoy.getFullYear() + 1, mes, Number(m[1]));
    return { fecha: d, resto: quita(m) };
  }
  m = /\b(?:el |al |dia )?(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/.exec(n);
  if (m) {
    const anyo = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : hoy.getFullYear();
    let d = new Date(anyo, Number(m[2]) - 1, Number(m[1]));
    if (!m[3] && d < dia0(hoy)) d = new Date(anyo + 1, Number(m[2]) - 1, Number(m[1]));
    return { fecha: d, resto: quita(m) };
  }
  m = /\b(?:el |al |dia )(\d{1,2})\b/.exec(n);
  if (m) {
    const num = Number(m[1]);
    if (num >= 1 && num <= 31) {
      let d = new Date(hoy.getFullYear(), hoy.getMonth(), num);
      if (d < dia0(hoy)) d = new Date(hoy.getFullYear(), hoy.getMonth() + 1, num);
      return { fecha: d, resto: quita(m) };
    }
  }
  return null;
}

export function leerDuracion(n: string): { min: number; resto: string } | null {
  const m = /\b(?:durante )?(media hora|un cuarto de hora|cuarto de hora|una hora|(\d+) ?(minutos|minuto|min|horas|hora|h)\b)/.exec(n);
  if (!m) return null;
  let min = 0;
  if (m[1] === 'media hora') min = 30;
  else if (m[1].includes('cuarto')) min = 15;
  else if (m[1] === 'una hora') min = 60;
  else min = Number(m[2]) * (/^(h|hora|horas)$/.test(m[3]) ? 60 : 1);
  return { min, resto: `${n.slice(0, m.index)} ${n.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').trim() };
}

export function hhmm(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// "hoy", "mañana" o "el viernes 7". Para la frase de confirmacion: tiene que leerse sola.
export function diaEnPalabras(d: Date, ahora: Date): string {
  const dias = Math.round((dia0(d).getTime() - dia0(ahora).getTime()) / 86400000);
  if (dias === 0) return 'hoy';
  if (dias === 1) return 'mañana';
  const semana = d.toLocaleDateString('es-ES', { weekday: 'long' });
  const fecha = dias > 0 && dias < 7 ? `${d.getDate()}` : `${d.getDate()} de ${d.toLocaleDateString('es-ES', { month: 'long' })}`;
  return `el ${semana} ${fecha}`;
}

// La clave del dia en hora local, la misma que entiende la agenda en ?fecha=.
export function diaClave(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
