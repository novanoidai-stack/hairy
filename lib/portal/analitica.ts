// GA4 del salon, solo si lo ha configurado y solo con el permiso de la clienta. El portal antiguo
// cargaba gtag.js antes de preguntar, y el aviso de cookies salia aunque el salon no midiera nada.

import { guardarLocal, leerLocal } from './almacen';

const CLAVE = 'mecha-analytics-consent';

export interface ConfigAnalitica {
  enabled?: boolean;
  measurementId?: string;
}

export function analiticaConfigurada(c?: ConfigAnalitica | null): boolean {
  return !!c?.enabled && !!c.measurementId;
}

export function decisionGuardada(): boolean | null {
  const v = leerLocal<boolean>(CLAVE);
  return typeof v === 'boolean' ? v : null;
}

export function guardarDecision(acepta: boolean): void {
  guardarLocal(CLAVE, acepta);
}

let lista = false;

export async function activarAnalitica(c: ConfigAnalitica, slug: string, nombre: string): Promise<void> {
  if (lista || !c.measurementId) return;
  const { initGA4, giveConsent, trackPageView, AnalyticsEvents } = await import('../analytics');
  initGA4({ measurementId: c.measurementId, enabled: true, consentGiven: true });
  giveConsent();
  trackPageView(`/r/${slug}`, nombre);
  AnalyticsEvents.portalView(slug, nombre);
  lista = true;
}

export async function medirPaso(paso: string, slug: string): Promise<void> {
  if (!lista) return;
  const { AnalyticsEvents } = await import('../analytics');
  AnalyticsEvents.stepView(paso, slug);
}

export async function medirReserva(id: string, visita: string, profesional: string, precio: number, slug: string): Promise<void> {
  if (!lista) return;
  const { AnalyticsEvents } = await import('../analytics');
  AnalyticsEvents.bookingCompleted(id, visita, profesional, precio, slug);
}
