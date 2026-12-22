/** Una clave que no se repite. La manda quien pide algo que no puede hacerse dos veces: al reintentar, va la misma. */
export function nuevaClave(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // randomUUID solo existe en paginas seguras y en navegadores de 2022 en adelante.
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}
