// Portal public tokens — paginas publicas (r/[slug], resena/[slug]).
//
// Tema CLARO crema, el mismo de la app (lib/designTokens.ts) y el del directorio
// publico. Antes seguia la paleta oscura de la landing, pero el recorrido de la
// clienta es directorio -> ficha -> reserva, y las tres deben verse igual: la
// landing oscura es para el salon que compra el software, no para quien reserva.
//
// Los nombres de token NO cambian: r/[slug], resena/[slug] y PortalGrupoModal
// siguen funcionando sin tocar sus referencias.

export const PORTAL_TOKENS = {
  bg: '#FFFFFF',        // lienzo crema calido
  panel: '#FFFFFF',     // panel principal (opaco: nada de blur, ver nota de rendimiento)
  card: '#ffffff',
  cardHi: '#F5F5F7',
  border: 'rgba(0,0,0,0.08)',
  borderHi: 'rgba(0,0,0,0.14)',
  text: '#1D1D1F',
  textSec: '#6E6E73',
  textTer: '#6E6E73',
  primary: '#D83A00',
  primaryHi: '#B53000',  // sobre fondo claro el acento "alto" es el profundo, por contraste
  primarySoft: 'rgba(216,58,0,0.12)',
  star: '#B25000',
  ember: '#B25000',      // alias de star (usado en r/[slug])
  success: '#1E7F4F',
  successSoft: 'rgba(30,127,79,0.14)',
  danger: '#D70015',
  dangerSoft: 'rgba(215,0,21,0.14)',
  warning: '#B25000',
  warningSoft: 'rgba(178,80,0,0.16)',
};

// Gradientes compartidos
export const FIRE_GRADIENT = 'linear-gradient(#D83A00,#D83A00)';

// Tipografia: la misma de la app y del directorio.
export const SANS_SERIF = 'Inter, system-ui, -apple-system, sans-serif';
