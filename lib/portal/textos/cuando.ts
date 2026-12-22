// Como se dice cuando: «hoy a las 17:00», «mañana a la 1:00», «el jueves a las 10:00». Lo comparten la
// portada (cuando abre), la tienda (hasta cuando se guarda) y los barberos a domicilio (cuando pueden).
// Siempre con el dia y la hora del local.
import { localeOf, normLang } from '@/lib/portalI18n';
import { claveDia, diferenciaDias, fmtDiaClave, fmtHora, hoyEnSalon } from '../tiempo';

const ES = {
  hoy: 'hoy a {h}', manana: 'mañana a {h}', dia: 'el {d} a {h}', y: ' y ',
  suelto: 'el {d}', mismo_mes: 'del {a} al {b}', dos_meses: 'del {a} al {b}',
};

const EN: Record<keyof typeof ES, string> = {
  hoy: 'today at {h}', manana: 'tomorrow at {h}', dia: '{d} at {h}', y: ' and ',
  suelto: '{d}', mismo_mes: '{a}–{b}', dos_meses: '{a} – {b}',
};

const textos = (idioma?: string | null) => (normLang(idioma) === 'en' ? EN : ES);

/** «las 21:00», «la 1:00»: para «hasta ...» y «a ...». En ingles, la hora sola. */
export function laHora(hora: string, idioma?: string | null): string {
  if (normLang(idioma) === 'en') return hora;
  return `${/^0?1:/.test(hora) ? 'la' : 'las'} ${hora}`;
}

/** De un dia y una hora del local. Pasada una semana se dice la fecha entera: «el jueves» seria otro. */
export function cuando(clave: string, hora: string, hoy: string, idioma?: string | null): string {
  const t = textos(idioma);
  const faltan = diferenciaDias(hoy, clave);
  const frase = faltan === 0 ? t.hoy : faltan === 1 ? t.manana : t.dia;
  const cerca = faltan > 1 && faltan < 7;
  const dia = fmtDiaClave(clave, localeOf(idioma), cerca ? { weekday: 'long' } : { weekday: 'long', day: 'numeric', month: 'long' });
  return frase.replace('{d}', dia).replace('{h}', laHora(hora, idioma));
}

/** Lo mismo desde un instante, como llega de la base de datos. */
export function cuandoEs(iso: string, ahora: Date, zona: string, idioma?: string | null): string {
  return cuando(claveDia(iso, zona), fmtHora(iso, localeOf(idioma), zona).replace(/^0(?=\d)/, ''), hoyEnSalon(zona, ahora), idioma);
}

/** «el 25 de diciembre», «del 1 al 15 de agosto», «del 28 de diciembre al 2 de enero». */
export function rangoDias([desde, hasta]: [string, string], idioma?: string | null): string {
  const t = textos(idioma);
  const largo = (c: string) => fmtDiaClave(c, localeOf(idioma), { day: 'numeric', month: 'long' });
  if (desde === hasta) return t.suelto.replace('{d}', largo(desde));
  const juntos = desde.slice(0, 7) === hasta.slice(0, 7);
  return (juntos ? t.mismo_mes : t.dos_meses).replace('{a}', juntos ? String(Number(desde.slice(8))) : largo(desde)).replace('{b}', largo(hasta));
}

/** «uno, dos y tres». */
export function enLista(partes: string[], idioma?: string | null): string {
  if (partes.length < 2) return partes[0] ?? '';
  return `${partes.slice(0, -1).join(', ')}${textos(idioma).y}${partes[partes.length - 1]}`;
}
