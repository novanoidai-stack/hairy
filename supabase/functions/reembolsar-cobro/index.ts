import { createClient } from 'jsr:@supabase/supabase-js@2';
import { clavePublicable, claveServicio } from '../shared/claveServicio.ts';
import { PasarelaNoConfigurada, stripeParaNegocio } from '../_shared/stripeNegocio.ts';

// Reembolso de un cobro online (Stripe) desde Mecha. Auth staff (verify_jwt). Autoriza con
// iniciar_reembolso_cobro, hace el refund en Stripe y persiste via registrar_reembolso (idempotente,
// el webhook charge.refunded tambien concilia). S5: usa la cuenta Stripe del negocio o plataforma.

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

    const { cobro_id, importe_cents } = await req.json().catch(() => ({}));
    if (!cobro_id) return json({ error: 'cobro_id requerido' }, 400);

    const userClient = createClient(url, clavePublicable(), {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: info, error: eAuth } = await userClient.rpc('iniciar_reembolso_cobro', {
      p_cobro_id: cobro_id, p_importe_cents: importe_cents ?? null,
    });
    if (eAuth) return json({ error: eAuth.message ?? 'no_reembolsable' }, 400);
    if (!info?.ok) return json({ error: 'no_reembolsable' }, 400);

    const { data: pg } = await service.from('pagos').select('negocio_id').eq('id', info.pago_id).maybeSingle();
    const stripe = await stripeParaNegocio(service, (pg as { negocio_id?: string } | null)?.negocio_id ?? null);

    const refund = await stripe.refunds.create({
      payment_intent: info.payment_intent as string,
      amount: info.importe_cents as number,
    });

    await service.rpc('registrar_reembolso', {
      p_payment_intent: info.payment_intent,
      p_importe_cents: info.importe_cents,
      p_refund_id: refund.id,
    });

    return json({ ok: true, refund_id: refund.id, importe_cents: info.importe_cents });
  } catch (e) {
    if (e instanceof PasarelaNoConfigurada) return json({ error: 'pasarela_no_configurada' }, 409);
    console.error('[reembolsar-cobro]', e);
    return json({ error: 'error_interno' }, 500);
  }
});
