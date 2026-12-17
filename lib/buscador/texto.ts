// Comparacion de texto para el buscador. Sin acentos ni mayusculas: en un mostrador nadie
// escribe "Martínez" con tilde. Funciones puras, sin React ni red.

export function normalizar(s: string | null | undefined): string {
  return (s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function palabras(s: string | null | undefined): string[] {
  return normalizar(s).split(/[^a-z0-9@.+]+/).filter(Boolean);
}

// True si a y b se diferencian en una sola letra (sobra, falta, cambia o dos cruzadas). Es lo que
// separa "Mrata" de "Marta" sin traer falsos positivos; con dos errores ya se cuela cualquiera.
export function aUnaLetra(a: string, b: string): boolean {
  if (a === b) return true;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  let i = 0;
  while (i < la && i < lb && a[i] === b[i]) i++;
  if (la === lb) {
    if (a.slice(i + 1) === b.slice(i + 1)) return true;
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  }
  return la > lb ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

// Cuanto se parece lo escrito a un texto ya troceado. 0 es que no tiene que ver.
//   100 exacto · 90 empieza igual · 80 todas las palabras empiezan por lo escrito
//   60 lo escrito esta dentro · 30 a una letra (solo si no hay nada mejor)
export function puntuar(consulta: string, tokens: string[], texto: string, palabrasTexto: string[]): number {
  if (!consulta) return 0;
  if (texto === consulta) return 100;
  if (texto.startsWith(consulta)) return 90;
  if (tokens.every((t) => palabrasTexto.some((p) => p.startsWith(t)))) {
    // La primera palabra del nombre pesa mas que un segundo apellido.
    return palabrasTexto[0]?.startsWith(tokens[0]) ? 85 : 80;
  }
  if (consulta.length >= 3 && tokens.every((t) => texto.includes(t))) return 60;
  return 0;
}

export function puntuarAproximado(tokens: string[], palabrasTexto: string[]): number {
  const largas = tokens.filter((t) => t.length >= 4);
  if (largas.length === 0 || largas.length !== tokens.length) return 0;
  const casa = largas.every((t) =>
    palabrasTexto.some((p) => aUnaLetra(t, p) || aUnaLetra(t, p.slice(0, t.length))));
  return casa ? 30 : 0;
}
