import { createClient } from 'jsr:@supabase/supabase-js@2';
import { clavePublicable, claveServicio } from '../shared/claveServicio.ts';
import { PasarelaNoConfigurada, stripeParaNegocio } from '../_shared/stripeNegocio.ts';

// Captura un hold (fianza retenida). Auth staff (verify_jwt). S5: usa la cuenta Stripe del negocio
// (la misma con la que se coloco el hold) o fallback a plataforma.

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const url = Deno.env.get('SUPABASE_URL') ?? '';
const service = createClient(url, claveServicio());

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader) return json({ error: 'no_autorizado' }, 401);

    const { pago_id, cita_id, importe_cents } = await req.json().catch(() => ({}));
    if (!pago_id && !cita_id) return json({ error: 'pago_id o cita_id requerido' }, 400);

    const userClient = createClient(url, clavePublicable(), {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: info, error: eAuth } = await userClient.rpc('iniciar_captura_hold', {
      p_pago_id: pago_id ?? null, p_cita_id: cita_id ?? null, p_importe_cents: importe_cents ?? null,
    });
    if (eAuth) return json({ error: eAuth.message ?? 'no_capturable' }, 400);
    if (!info?.ok) return json({ error: 'no_capturable' }, 400);

    const { data: pg } = await service.from('pagos').select('negocio_id').eq('id', info.pago_id).maybeSingle();
    const stripe = await stripeParaNegocio(service, (pg as { negocio_id?: string } | null)?.negocio_id ?? null);

    await stripe.paymentIntents.capture(info.payment_intent as string, {
      amount_to_capture: info.importe_cents as number,
    });

    await service.rpc('registrar_captura_hold', {
      p_pago_id: info.pago_id, p_importe_cents: info.importe_cents,
    });

    return json({ ok: true, pago_id: info.pago_id, importe_cents: info.importe_cents });
  } catch (e) {
    if (e instanceof PasarelaNoConfigurada) return json({ error: 'pasarela_no_configurada' }, 409);
    console.error('[capturar-hold]', e);
    return json({ error: 'error_interno' }, 500);
  }
});
