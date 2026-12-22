// Formato de dinero y numeros de toda la app. UNICA puerta (H-6.6 / H-9.4): antes habia 52
// `toFixed(2)` + `€` en 14 ficheros y lo que se leia en pantalla era `176.00€`.
//
// Se agrupa siempre ('always'): con la regla por defecto de es-ES, 1234 sale sin punto y 12345
// con punto, y en una columna de importes eso baila. El espacio antes del simbolo es duro para
// que el `€` no se quede solo en la linea siguiente.

const opcionesGrupo = { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions;

const EUR_2 = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', ...opcionesGrupo });
const EUR_0 = new Intl.NumberFormat('es-ES', {
  style: 'currency', currency: 'EUR', minimumFractionDigits: 0, maximumFractionDigits: 0, ...opcionesGrupo,
});
const NUM_0 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0, ...opcionesGrupo });
const NUM_1 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1, ...opcionesGrupo });

const SIN_DATO = '—';

type OpcionesEuros = {
  /** 'siempre' = 45,00 €. 'nunca' = 45 €. 'auto' = decimales solo si hay centimos. */
  decimales?: 'siempre' | 'nunca' | 'auto';
  /** Antepone + a los positivos. Para diferencias, nunca para saldos. */
  signo?: boolean;
};

/** Importe en CENTIMOS, que es como se guarda y se calcula todo: "1.234,50 €". */
export function formatEUR(cents: number | null | undefined, opciones: OpcionesEuros = {}): string {
  if (cents == null || !Number.isFinite(cents)) return SIN_DATO;
  const { decimales = 'siempre', signo = false } = opciones;
  const entero = Math.round(cents) % 100 === 0;
  const fmt = decimales === 'nunca' || (decimales === 'auto' && entero) ? EUR_0 : EUR_2;
  const texto = fmt.format(cents / 100);
  return signo && cents > 0 ? `+${texto}` : texto;
}

/** El mismo formato cuando el valor ya viene en euros (servicios.precio, motor de comisiones). */
export function formatEuros(euros: number | null | undefined, opciones: OpcionesEuros = {}): string {
  if (euros == null || !Number.isFinite(euros)) return SIN_DATO;
  return formatEUR(Math.round(euros * 100), opciones);
}

/** "1.234". */
export function formatNumero(n: number | null | undefined, decimales: 0 | 1 = 0): string {
  if (n == null || !Number.isFinite(n)) return SIN_DATO;
  return (decimales === 1 ? NUM_1 : NUM_0).format(n);
}

/** "12 %". Con espacio duro, como pide la RAE. */
export function formatPct(n: number | null | undefined, decimales: 0 | 1 = 0): string {
  if (n == null || !Number.isFinite(n)) return SIN_DATO;
  return `${formatNumero(n, decimales)} %`;
}

/** Plural de andar por casa: "1 cita", "3 citas". */
export function contar(n: number, singular: string, plural = `${singular}s`): string {
  return `${formatNumero(n)} ${n === 1 ? singular : plural}`;
}

/**
 * Lo que alguien escribe en un campo de importe, a centimos. Admite coma y punto, y el punto de
 * miles que deja el propio formato ("1.234,50"). Sin coma, un punto con tres cifras justas detras es de
 * miles: nadie escribe milesimas de euro, y "1.250" se leia como 1,25. Devuelve null si no es un importe.
 */
export function aCentimos(texto: string | null | undefined): number | null {
  const limpio = (texto ?? '').replace(/[\s €]/g, '');
  if (!limpio) return null;
  const conMiles = limpio.includes(',') || /^-?[1-9]\d{0,2}(\.\d{3})+$/.test(limpio);
  const normal = conMiles ? limpio.replace(/\./g, '').replace(',', '.') : limpio;
  if (!/^-?\d*\.?\d+$/.test(normal) && !/^-?\d+\.$/.test(normal)) return null;
  const euros = Number(normal);
  return Number.isFinite(euros) ? Math.round(euros * 100) : null;
}

/** Centimos a lo que se pone en un input editable: "45" o "12,50", sin simbolo. */
export function centimosATexto(cents: number): string {
  const euros = cents / 100;
  return Number.isInteger(euros) ? String(euros) : euros.toFixed(2).replace('.', ',');
}
