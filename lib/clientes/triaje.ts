// De que va un mensaje, sin leerlo entero. Sirve para ordenar la mirada, no para decidir nada.
// El patron anterior buscaba "ya" y "mal" sin limite de palabra, asi que "playa" era Urgente y
// "normal" era Queja. Modulo puro: `deno test lib/clientes/`.
import { normalizarTexto } from './busqueda.ts';

const PATRONES: [string, RegExp][] = [
  ['Urgente', /\b(urgente|urgencia|cuanto antes|lo antes posible)\b/],
  ['Queja', /\b(queja|reclamacion|reclamar|problema|enfadad[ao]|fatal)\b/],
  ['Presupuesto', /\b(presupuesto|cotizacion)\b/],
  ['Cita', /\b(cita|reservar|reserva|hueco|disponibilidad|cuando tienes)\b/],
  ['Precio', /\b(precio|cuanto cuesta|cuanto vale|tarifa)\b/],
  ['Publicidad', /\b(seo|publicidad|posicionamiento|promocionar tu)\b/],
];

export function triaje(textos: string[]): string | null {
  const t = normalizarTexto(textos.join(' '));
  return PATRONES.find(([, r]) => r.test(t))?.[0] ?? null;
}
