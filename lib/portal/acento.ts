// El color del salon en el portal. Lo elige el salon y puede ser cualquiera, asi que hay que
// garantizar que se lee: el texto encima y el texto de ese color tienen que pasar AA.

const TINTA = '#1D1D1F';
const BLANCO = '#FFFFFF';

// El valor con el que nacia todo salon. Nadie lo ha elegido: es la marca antigua de Mecha, y en
// el portal manda el salon. Sin color propio, el portal va en tinta, que luce con cualquier logo.
const SIN_ELEGIR = new Set(['#f4501e', '']);

export interface ColoresAcento {
  acento: string;
  sobreAcento: string;
  acentoTexto: string;
}

function canales(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

function luminancia([r, g, b]: [number, number, number]): number {
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contraste(a: string, b: string): number {
  const ca = canales(a);
  const cb = canales(b);
  if (!ca || !cb) return 1;
  const [claro, oscuro] = [luminancia(ca), luminancia(cb)].sort((x, y) => y - x);
  return (claro + 0.05) / (oscuro + 0.05);
}

function aHex(c: [number, number, number]): string {
  return `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

// Oscurece poco a poco hasta que se lea sobre blanco. Conserva el tono del salon.
function legibleSobreBlanco(hex: string): string {
  const base = canales(hex);
  if (!base) return TINTA;
  for (let f = 1; f >= 0; f -= 0.04) {
    const c = base.map((v) => v * f) as [number, number, number];
    if (contraste(aHex(c), BLANCO) >= 4.5) return aHex(c);
  }
  return TINTA;
}

// La web propia de un negocio puede ir en oscuro. Ahi el mismo color se aclara lo justo para que se
// lea sobre las tarjetas, que son lo mas claro de esa pagina.
const TARJETA_OSCURA = '#1C1C1E';
export const TINTA_CLARA = '#F5F5F7';

function aclararHasta(base: [number, number, number], minimo: number): string {
  for (let f = 0; f <= 1; f += 0.04) {
    const c = base.map((v) => v + (255 - v) * f) as [number, number, number];
    if (contraste(aHex(c), TARJETA_OSCURA) >= minimo) return aHex(c);
  }
  return TINTA_CLARA;
}

// Un negro o un gris aclarados parecen un boton apagado: ahi la marca es el blanco del rotulo.
export function sinTono(c: [number, number, number]): boolean {
  return Math.max(...c) - Math.min(...c) < 24;
}

export function coloresDeAcento(hex: string | null | undefined, oscuro = false): ColoresAcento {
  const valor = (hex || '').trim().toLowerCase();
  const base = SIN_ELEGIR.has(valor) ? null : canales(valor);
  if (oscuro) {
    if (!base || sinTono(base)) return { acento: TINTA_CLARA, sobreAcento: TINTA, acentoTexto: TINTA_CLARA };
    const acento = aclararHasta(base, 3);
    return {
      acento,
      sobreAcento: contraste(acento, BLANCO) >= contraste(acento, TINTA) ? BLANCO : TINTA,
      acentoTexto: aclararHasta(base, 4.5),
    };
  }
  if (!base) return { acento: TINTA, sobreAcento: BLANCO, acentoTexto: TINTA };
  const acento = valor.startsWith('#') ? valor : `#${valor}`;
  return {
    acento,
    sobreAcento: contraste(acento, BLANCO) >= contraste(acento, TINTA) ? BLANCO : TINTA,
    acentoTexto: legibleSobreBlanco(acento),
  };
}
