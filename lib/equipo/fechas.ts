// Fechas de calendario de Equipo: dias del salon, sin hora y en hora local.
//
// Una `Fecha` es 'YYYY-MM-DD'. Se trabaja con cadenas y no con Date porque casi todo aqui es
// aritmetica de dias, y con Date sale mal justo donde no se mira: `toISOString()` da el dia anterior
// en Espana y sumar 86.400.000 ms se come un dia en el cambio de hora.
//
// LAS DOS TABLAS DE HORARIO CUENTAN LOS DIAS AL REVES (scripts/vigilantes/horarios-convenio.mjs):
//   horarios_profesional.dia_semana -> 0 = DOMINGO, igual que Date.getDay()
//   negocio_horarios.dia_semana     -> 0 = LUNES
// Esta pantalla las cruzo sin convertir durante meses: avisaba de que el salon cerraba el sabado
// (leia el domingo) y de que el viernes por la tarde caia fuera de horario (leia el sabado). Por eso
// la conversion vive aqui, con nombre y con test, y ningun componente hace `% 7` por su cuenta.

export type Fecha = string;

const dos = (n: number) => String(n).padStart(2, '0');

export const aFecha = (d: Date): Fecha => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;

export function deFecha(f: Fecha, hora = '00:00'): Date {
  const [y, m, d] = f.split('-').map(Number);
  const [h, min] = hora.split(':').map(Number);
  return new Date(y, m - 1, d, h || 0, min || 0, 0, 0);
}

export function sumarDias(f: Fecha, n: number): Fecha {
  const [y, m, d] = f.split('-').map(Number);
  return aFecha(new Date(y, m - 1, d + n));
}

/** Dias de calendario de a hasta b. En UTC para que el cambio de hora no reste uno. */
export function diasEntre(a: Fecha, b: Fecha): number {
  const utc = (f: Fecha) => {
    const [y, m, d] = f.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((utc(b) - utc(a)) / 86400000);
}

/** Convenio de horarios_profesional: 0 = domingo. */
export const diaProfesional = (f: Fecha): number => deFecha(f).getDay();
/** Convenio de negocio_horarios: 0 = lunes. */
export const diaSalon = (f: Fecha): number => (diaProfesional(f) + 6) % 7;
export const salonAProfesional = (dia: number): number => (dia + 1) % 7;
export const profesionalASalon = (dia: number): number => (dia + 6) % 7;

export const lunesDe = (f: Fecha): Fecha => sumarDias(f, -diaSalon(f));
export const semanaDe = (f: Fecha): Fecha[] => Array.from({ length: 7 }, (_, i) => sumarDias(lunesDe(f), i));

export const inicioDeMes = (f: Fecha): Fecha => `${f.slice(0, 7)}-01`;
export function finDeMes(f: Fecha): Fecha {
  const [y, m] = f.split('-').map(Number);
  return aFecha(new Date(y, m, 0));
}
export function sumarMeses(f: Fecha, n: number): Fecha {
  const [y, m] = f.split('-').map(Number);
  return aFecha(new Date(y, m - 1 + n, 1));
}

/** Rejilla de un mes de lunes a domingo, con huecos null para cuadrar las semanas. */
export function celdasDeMes(f: Fecha): Array<Fecha | null> {
  const primero = inicioDeMes(f);
  const ultimo = finDeMes(f);
  const celdas: Array<Fecha | null> = Array.from({ length: diaSalon(primero) }, () => null);
  for (let d = primero; d <= ultimo; d = sumarDias(d, 1)) celdas.push(d);
  while (celdas.length % 7 !== 0) celdas.push(null);
  return celdas;
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
/** Indice = Date.getDay(), 0 = domingo. */
export const NOMBRES_DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
/** Los dias tal como se leen en el salon: de lunes a domingo, en el convenio de horarios_profesional. */
export const DIAS_LUNES_PRIMERO = [1, 2, 3, 4, 5, 6, 0];
export const INICIALES_DIA = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];

export const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const numeroDia = (f: Fecha): number => Number(f.slice(8, 10));
const mesDe = (f: Fecha) => MESES[Number(f.slice(5, 7)) - 1];

/** "viernes 6 de noviembre". */
export const textoLargo = (f: Fecha): string => `${NOMBRES_DIA[diaProfesional(f)]} ${numeroDia(f)} de ${mesDe(f)}`;
/** "6 de noviembre". */
export const textoDia = (f: Fecha): string => `${numeroDia(f)} de ${mesDe(f)}`;
/** "noviembre de 2026". */
export const textoMes = (f: Fecha): string => `${mesDe(f)} de ${f.slice(0, 4)}`;
export const soloMes = (f: Fecha): string => mesDe(f);

/** Lo minimo que se entiende desde `ref`: "12", "3 de diciembre" o "3 de enero de 2027". */
export function textoDiaDesde(f: Fecha, ref: Fecha): string {
  if (f.slice(0, 7) === ref.slice(0, 7)) return String(numeroDia(f));
  if (f.slice(0, 4) === ref.slice(0, 4)) return textoDia(f);
  return `${textoDia(f)} de ${f.slice(0, 4)}`;
}

/** "Del 2 al 8 de noviembre" o, si cruza de mes, "Del 30 de noviembre al 6 de diciembre". */
export function textoRango(a: Fecha, b: Fecha): string {
  if (a === b) return mayuscula(textoDia(a));
  if (a.slice(0, 7) === b.slice(0, 7)) return `Del ${numeroDia(a)} al ${textoDia(b)}`;
  return `Del ${textoDia(a)} al ${textoDia(b)}`;
}
