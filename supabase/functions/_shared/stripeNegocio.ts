// Resuelve el cliente Stripe de un negocio. Prioridad:
//  1. Connect  -> el salon conecto su cuenta por OAuth: cargamos EN su cuenta con la clave de
//     PLATAFORMA + {stripeAccount: acct_...} (nunca guardamos su secret key).
//  2. BYO-key (legacy, en retirada) -> su secret key en Vault (pasarela_stripe_secret).
//
// NO HAY FALLBACK A LA PLATAFORMA, y no es un descuido. Lo hubo: un salon sin pasarela, o un
// fallo puntual al leerla (el catch lo tragaba), mandaba el dinero de sus clientas a la
// cuenta de Mecha sin que nadie lo supiera (H-11.2). Sin pasarela no se cobra: se avisa.
// Las suscripciones de Mecha no pasan por aqui: crear-checkout-suscripcion usa la plataforma.
import Stripe from 'npm:stripe@16';
import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2';

const PLATFORM_KEY = Deno.env.get('STRIPE_SECRET_KEY') ?? '';
const API_VERSION = '2024-06-20';

/** El salon no tiene pasarela: hay que decirselo a quien paga, no cobrar en otra cuenta. */
export class PasarelaNoConfigurada extends Error {
  constructor(negocioId: string | null) {
    super(`El negocio ${negocioId ?? '(sin negocio)'} no tiene pasarela de pago`);
    this.name = 'PasarelaNoConfigurada';
  }
}

export async function stripeParaNegocio(supabase: SupabaseClient, negocioId: string | null): Promise<Stripe> {
  if (!negocioId) throw new PasarelaNoConfigurada(negocioId);

  // 1) Connect: cargar en la cuenta conectada del salon.
  const { data: acct, error: eAcct } = await supabase.rpc('pasarela_stripe_account', { p_negocio_id: negocioId });
  if (eAcct) throw eAcct;
  if (typeof acct === 'string' && acct.startsWith('acct_')) {
    return new Stripe(PLATFORM_KEY, { apiVersion: API_VERSION, stripeAccount: acct });
  }

  // 2) BYO-key (legacy): la clave secreta del salon en Vault.
  const { data: sk, error: eSk } = await supabase.rpc('pasarela_stripe_secret', { p_negocio_id: negocioId });
  if (eSk) throw eSk;
  if (typeof sk === 'string' && sk.length > 10) return new Stripe(sk, { apiVersion: API_VERSION });

  throw new PasarelaNoConfigurada(negocioId);
}

// A donde puede volver Stripe. La URL la manda el navegador: sin esto, cualquiera generaria
// un checkout legitimo que acaba en la pagina que quiera.
const VUELTA_PERMITIDA = /^(https:\/\/(www\.)?mechaa\.es|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)(\/|$)/;

export function urlDeVuelta(valor: unknown, porDefecto: string): string {
  return typeof valor === 'string' && VUELTA_PERMITIDA.test(valor) ? valor : porDefecto;
}

export async function webhookSecretParaNegocio(supabase: SupabaseClient, negocioId: string | null): Promise<string> {
  const platform = Deno.env.get('STRIPE_WEBHOOK_SECRET') ?? '';
  if (!negocioId) return platform;
  try {
    const { data } = await supabase.rpc('pasarela_stripe_webhook_secret', { p_negocio_id: negocioId });
    if (typeof data === 'string' && data.length > 5) return data;
  } catch { /* fallback */ }
  return platform;
}
