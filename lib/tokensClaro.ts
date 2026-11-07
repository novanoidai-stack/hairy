// La paleta de Mecha en claro, con sus valores de verdad. Las reglas estan en
// docs/fase-b/LENGUAJE.md: neutros y un solo acento, jerarquia con tamano y aire, y el estado por
// la forma antes que por el color.
//
// Se importa directamente solo donde hace falta un color real y no una variable CSS: PDF, ventanas
// de impresion, correos. Las pantallas usan lib/designTokens, que en web resuelve a var(--m-*) para
// que el modo oscuro cambie los estilos en linea sin tocarlos.
//
// El color de texto tiene cuatro niveles:
// - text: titulos y lo importante.
// - textSecondary: cuerpo y descripciones.
// - textTertiary: pistas. No para datos criticos: sobre blanco se queda en 3,6:1.
// - textMuted: deshabilitado.

export const TOKENS_CLARO = {
  // Backgrounds — crema cálido sobre el que destacan tarjetas blancas
  bg: '#FFFFFF',        // lienzo
  bgPanel: '#FFFFFF',   // barras y paneles
  bgCard: '#FFFFFF',    // objetos
  bgCardHi: '#F5F5F7',  // superficie y hover

  // Gradiente fuego (CTAs, badges, highlights IA) — UNICA fuente de verdad
  fireGradient: 'linear-gradient(#D83A00,#D83A00)',

  // Cadenas de citas (grupo_id). Una cadena es una RELACION entre citas, no un
  // estado: por eso NO tiñe el bloque (eso lo hace solo el estado) y vive en el
  // riel exterior, en carbón cálido, que no compite con ámbar/fuego/verde/rojo.
  // Antes esto era un gradiente slate/indigo de Tailwind: pintaba la cita de
  // negro en un tema crema y encima chocaba con el chip de estado.
  chainRail: '#6E6E73',
  chainRailSoft: 'rgba(92,82,73,0.22)',
  chainDot: '#D83A00',

  // Tokens específicos de la capa IA (superficies Chispa)
  ia: {
    // Bloques del panel (burbujas, tarjetas de acción, formularios)
    bloqueBorder: 'rgba(0,0,0,0.08)',
    bloqueBorderHi: 'rgba(0,0,0,0.14)',
    bloqueRadius: 14,
    bloquePadding: '12px 14px',

    // Mensaje de usuario (burbuja derecha)
    mensajeUserBg: '#D83A00',
    mensajeUserRadius: 14,
    mensajeUserPadding: '9px 12px',

    // Estados de carga/vacío/error
    vacioColor: '#C7C7CC',
    errorBackground: 'rgba(215,0,21,0.14)',
    errorBorder: 'rgba(215,0,21,0.55)',

    // Drawer del panel
    drawerBackdrop: 'rgba(8,6,4,0.40)',
    drawerShadow: '-18px 0 50px rgba(0,0,0,0.16)',
    drawerBorder: 'rgba(0,0,0,0.1)',

    // Botón flotante (pestana lanzadora)
    launcherShadow: '0 8px 24px rgba(181,48,0,0.32)',
    launcherPadding: '12px 8px 14px',
  },

  // Borders — tinte cálido oscuro para que se vean sobre blanco/crema
  border: 'rgba(0,0,0,0.08)',
  borderHi: 'rgba(0,0,0,0.14)',
  borderHiHi: 'rgba(0,0,0,0.22)',

  // Text — carbón cálido, alto contraste
  text: '#1D1D1F',
  textSecondary: '#6E6E73',
  textTertiary: '#86868B',
  textMuted: '#C7C7CC',
  textSec: '#6E6E73',
  textTer: '#86868B',

  // Lo que va escrito encima de un relleno. En claro siempre es blanco; en oscuro el acento y la
  // tinta son claros y encima va negro. Sin estos tres, blanco sobre #FF6A2B se queda en 2,8:1.
  onPrimary: '#FFFFFF',
  onText: '#FFFFFF',
  onStatus: '#FFFFFF',

  // Un paso por encima de la superficie: hover de lo que ya es gris.
  surface2: '#ececf0',
  // Lo que se levanta dentro de un control gris: la opcion elegida.
  bgElevated: '#FFFFFF',

  // Velo detras de un modal. El fuerte, para lo que pide toda la atencion.
  overlay: 'rgba(0,0,0,0.28)',
  overlayHi: 'rgba(0,0,0,0.45)',
  overlayFijo: 'rgba(20,16,13,0.94)',

  // Primary (Fuego Mecha)
  primary: '#D83A00',
  primaryHi: '#B53000',                 // acento profundo: legible como texto/icono activo sobre claro
  primarySoft: 'rgba(216,58,0,0.12)',
  primaryGlow: 'rgba(216,58,0,0)',

  // Status colors
  success: '#1E7F4F',
  successSoft: 'rgba(30,127,79,0.14)',
  warning: '#B25000',
  warningSoft: 'rgba(178,80,0,0.16)',
  danger: '#D70015',
  dangerSoft: 'rgba(215,0,21,0.14)',

  // Variantes profundas de los semánticos, SOLO para texto pequeño (9–11px)
  // sobre su propio fondo *Soft. El color plano no llega a contraste AA a ese
  // tamaño: #B25000 sobre warningSoft se queda en ~3:1 y los chips de la agenda
  // se leían lavados. Estas sí pasan (~6:1). No usarlas como color de relleno.
  successHi: '#1E7F4F',
  warningHi: '#B25000',
  dangerHi: '#D70015',

  // Additional
  violet: '#1D1D1F',
  violetSoft: 'rgba(0,0,0,0.06)',
  cyan: '#0891b2',
  cyanSoft: 'rgba(8,145,178,0.14)',
  rose: '#e11d6b',

  // Categorías de servicio (aditivos — no reemplazan ningún token existente).
  // "violet" de arriba NO es morado de verdad (duplica primaryHi) y sigue en uso
  // en fichas de color/química e informes; por eso "purple" es un tono nuevo.
  indigo: '#4f46e5',
  purple: '#8b5cf6',
  teal: '#0d9488',
  slate: '#64748b',

  // Spacing
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
    xxl: 32,
  },

  // Border radius
  radius: {
    sm: 8,
    md: 12,
    lg: 18,
    full: 980,
  },

  // Font sizes
  fontSize: {
    xs: 11,
    sm: 13,
    base: 14,
    md: 16,
    lg: 18,
    xl: 20,
    xxl: 26,
    xxxl: 28,
  },

  // Font weights
  fontWeight: {
    normal: '400',
    medium: '500',
    semibold: '600',
    bold: '700',
  },
};

// Status metadata
export const STATUS_CLARO = {
  pendiente: { label: 'Pendiente', color: '#B25000', soft: 'rgba(178,80,0,0.16)' },
  confirmada: { label: 'Confirmada', color: '#D83A00', soft: 'rgba(216,58,0,0.12)' },
  completada: { label: 'Completada', color: '#1E7F4F', soft: 'rgba(30,127,79,0.14)' },
  no_show: { label: 'No-show', color: '#D70015', soft: 'rgba(215,0,21,0.14)' },
  cancelada: { label: 'Cancelada', color: '#6E6E73', soft: 'rgba(138,125,112,0.14)' },
};
