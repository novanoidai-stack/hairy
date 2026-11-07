// Tokens de diseno en web: la misma forma que designTokens.ts, pero cada color es una variable CSS.
// Asi un `color: T.text` en linea cambia solo con el tema, sin repintar nada desde JavaScript. Las
// variables se definen en app/globals.css, en claro y en oscuro.
//
// Una variable no se puede manipular como texto: `${T.primary}22` da un color invalido y `alfa()`
// es la forma de hacerlo. Y no sirve fuera de la pagina: un PDF, una ventana de impresion o lo que
// se guarde en la base de datos usan TOKENS_CLARO, que son valores de verdad.
import { STATUS_CLARO, TOKENS_CLARO } from './tokensClaro';

export { TOKENS_CLARO };

export const DESIGN_TOKENS: typeof TOKENS_CLARO = {
  ...TOKENS_CLARO,

  bg: 'var(--m-fondo)',
  bgPanel: 'var(--m-panel)',
  bgCard: 'var(--m-tarjeta)',
  bgCardHi: 'var(--m-tarjeta-hi)',
  surface2: 'var(--m-superficie-2)',
  bgElevated: 'var(--m-elevado)',
  overlay: 'var(--m-velo)',
  overlayHi: 'var(--m-velo-fuerte)',
  overlayFijo: 'var(--m-velo-tapa)',

  fireGradient: 'linear-gradient(var(--m-acento),var(--m-acento))',

  chainRail: 'var(--m-tinta-2)',
  chainRailSoft: 'var(--m-linea-2)',
  chainDot: 'var(--m-acento)',

  ia: {
    ...TOKENS_CLARO.ia,
    bloqueBorder: 'var(--m-linea)',
    bloqueBorderHi: 'var(--m-linea-2)',
    mensajeUserBg: 'var(--m-acento)',
    vacioColor: 'var(--m-tinta-4)',
    errorBackground: 'var(--m-error-suave)',
    errorBorder: 'var(--m-error)',
    drawerBackdrop: 'var(--m-velo)',
    drawerBorder: 'var(--m-linea)',
  },

  border: 'var(--m-linea)',
  borderHi: 'var(--m-linea-2)',
  borderHiHi: 'var(--m-linea-3)',

  text: 'var(--m-tinta)',
  textSecondary: 'var(--m-tinta-2)',
  textTertiary: 'var(--m-tinta-3)',
  textMuted: 'var(--m-tinta-4)',
  textSec: 'var(--m-tinta-2)',
  textTer: 'var(--m-tinta-3)',

  onPrimary: 'var(--m-sobre-acento)',
  onText: 'var(--m-sobre-tinta)',
  onStatus: 'var(--m-sobre-estado)',

  primary: 'var(--m-acento)',
  primaryHi: 'var(--m-acento-hondo)',
  primarySoft: 'var(--m-acento-suave)',
  primaryGlow: 'transparent',

  success: 'var(--m-bien)',
  successSoft: 'var(--m-bien-suave)',
  warning: 'var(--m-aviso)',
  warningSoft: 'var(--m-aviso-suave)',
  danger: 'var(--m-error)',
  dangerSoft: 'var(--m-error-suave)',
  successHi: 'var(--m-bien)',
  warningHi: 'var(--m-aviso)',
  dangerHi: 'var(--m-error)',

  violet: 'var(--m-tinta)',
  violetSoft: 'var(--m-superficie)',
  cyan: 'var(--m-cian)',
  cyanSoft: 'var(--m-cian-suave)',
  rose: 'var(--m-rosa)',
  indigo: 'var(--m-indigo)',
  purple: 'var(--m-purpura)',
  teal: 'var(--m-turquesa)',
  slate: 'var(--m-pizarra)',
};

export const STATUS_META: typeof STATUS_CLARO = {
  pendiente: { ...STATUS_CLARO.pendiente, color: 'var(--m-aviso)', soft: 'var(--m-aviso-suave)' },
  confirmada: { ...STATUS_CLARO.confirmada, color: 'var(--m-acento)', soft: 'var(--m-acento-suave)' },
  completada: { ...STATUS_CLARO.completada, color: 'var(--m-bien)', soft: 'var(--m-bien-suave)' },
  no_show: { ...STATUS_CLARO.no_show, color: 'var(--m-error)', soft: 'var(--m-error-suave)' },
  cancelada: { ...STATUS_CLARO.cancelada, color: 'var(--m-tinta-2)', soft: 'var(--m-superficie)' },
};

/**
 * Un color con transparencia. Es la forma de escribir `${color}22` que funciona con una variable.
 *
 * rgb(canales / alfa) en vez de color-mix: lo entienden navegadores anteriores y no deja sin fondo
 * a una tableta vieja. Va envuelto en var(--x, ...) porque react-native-web solo deja pasar los
 * colores que empiezan por var(: el resto los parsea, no los entiende y los tira.
 */
export function alfa(color: string, opacidad: number): string {
  const variable = /^var\((--[\w-]+)\)$/.exec(color);
  if (variable) return `var(--sin-definir, rgb(var(${variable[1]}-rgb) / ${opacidad}))`;
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color);
  if (!m) return color;
  const hex = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
  const canal = (i: number) => parseInt(hex.slice(i, i + 2), 16);
  return `rgba(${canal(0)},${canal(2)},${canal(4)},${opacidad})`;
}
