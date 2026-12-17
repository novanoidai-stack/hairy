// Tokens de diseno para nativo y para los tests. En web manda designTokens.web.ts, con la misma
// forma pero resuelta a var(--m-*). Los valores viven en tokensClaro.ts.
import { STATUS_CLARO, TOKENS_CLARO } from './tokensClaro';

export { TOKENS_CLARO };
export const DESIGN_TOKENS = TOKENS_CLARO;
export const STATUS_META = STATUS_CLARO;

/** Un color con transparencia. Es la forma de escribir `${color}22` que funciona tambien en web. */
export function alfa(color: string, opacidad: number): string {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color);
  if (!m) return color;
  const hex = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
  const canal = (i: number) => parseInt(hex.slice(i, i + 2), 16);
  return `rgba(${canal(0)},${canal(2)},${canal(4)},${opacidad})`;
}
