// Edge Function: send-reset
// Envia el correo para cambiar la contrasena por el SMTP de Hostinger, con la marca de Mecha o con la del
// negocio de esa cuenta si la lleva puesta en el programa (shared/correoNegocio.ts).
//
// Cuerpo (POST JSON): { email }
// Respuestas:
//   200 { exists:false, sent:false }                 -> no hay cuenta con ese correo
//   200 { exists:true,  sent:true  }                 -> correo branded enviado
//   200 { exists:true,  sent:false, error:'smtp_not_configured' }
//   502 { exists:true,  sent:false, error:'send_failed' }
//   4xx { error: codigo }
//
// Secretos (Supabase -> Edge Functions -> Secrets):
//   SMTP_HOST (def smtp.hostinger.com) SMTP_PORT (def 465) SMTP_USER SMTP_PASS SMTP_FROM
// Inyectados por Supabase: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { SMTPClient } from 'https://deno.land/x/denomailer@1.6.0/mod.ts';
import { claveServicio } from '../shared/claveServicio.ts';
import { asunto, correoContrasena, marcaDelNegocio, remitente } from '../shared/correoNegocio.ts';
import { ipDelVisitante } from '../shared/limiteIA.ts';
import { corsPublico as cors } from '../shared/origenes.ts';

function json(body: unknown, status = 200, req?: Request) {
  return new Response(JSON.stringify(body), { status, headers: { ...(req ? cors(req) : {}), 'Content-Type': 'application/json' } });
}

// Sin limite, cualquiera le llena el buzon a otra persona con nuestro remite. Se cuenta por las dos puntas:
// quien lo pide y a quien se escribe. Si la cuenta falla no se bloquea a nadie, pero queda apuntado: el
// limite anterior miraba una tabla que no existia, dejaba pasar siempre y no se quejaba.
// deno-lint-ignore no-explicit-any
async function cabe(admin: any, cubo: string, clave: string, max: number): Promise<boolean> {
  const { data, error } = await admin.rpc('check_rate_limit', { p_cubo: cubo, p_clave: clave, p_max: max, p_minutos: 60 });
  if (error) console.error('rate_limit_error', error.message);
  return data !== false;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, req);

  let payload: { email?: string } = {};
  try { payload = await req.json(); } catch (_e) { return json({ error: 'bad_json' }, 400, req); }

  const email = (payload.email || '').trim().toLowerCase();
  if (!email || !email.includes('@') || !email.includes('.')) return json({ error: 'invalid_email' }, 400, req);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, claveServicio(), { auth: { autoRefreshToken: false, persistSession: false } });

  const ip = ipDelVisitante(req);
  if ((ip && !await cabe(admin, 'reset_ip', ip, 10)) || !await cabe(admin, 'reset_correo', email, 3)) return json({ error: 'too_many_attempts', message: 'Demasiados intentos. Por favor, espera 1 hora antes de volver a intentar.' }, 429, req);

  // generateLink('recovery') falla si el usuario no existe -> sirve de check.
  const { data, error } = await admin.auth.admin.generateLink({ type: 'recovery', email });
  const testigo = data?.properties?.hashed_token;
  if (error || !testigo || !data?.user) return json({ exists: false, sent: false }, 200, req);

  const { data: perfil } = await admin.from('profiles').select('negocio_id').eq('id', data.user.id).maybeSingle();
  const marca = await marcaDelNegocio(admin, perfil?.negocio_id);
  const html = correoContrasena({
    marca,
    origen: req.headers.get('origin'),
    testigo,
    texto: `Has pedido una contraseña nueva para entrar en ${marca.nombre}.`,
    aviso: 'Si no lo has pedido tú, no hagas nada: tu contraseña no cambia.',
  });

  const host = Deno.env.get('SMTP_HOST') || Deno.env.get('EMAIL_HOST') || 'smtp.hostinger.com';
  const port = Number(Deno.env.get('SMTP_PORT') || Deno.env.get('EMAIL_PORT') || '465');
  const usr = Deno.env.get('SMTP_USER') || Deno.env.get('EMAIL_USER');
  const pass = Deno.env.get('SMTP_PASS') || Deno.env.get('EMAIL_PASS');
  if (!usr || !pass) return json({ exists: true, sent: false, error: 'smtp_not_configured' }, 200, req);
  const from = remitente(marca, Deno.env.get('SMTP_FROM') || Deno.env.get('EMAIL_FROM') || usr);

  const client = new SMTPClient({ connection: { hostname: host, port, tls: true, auth: { username: usr, password: pass } } });
  try {
    await client.send({ from, to: email, subject: asunto(`Tu contraseña de ${marca.nombre}`), html });
    await client.close();
  } catch (e) {
    console.error('smtp_error', String(e));
    try { await client.close(); } catch (_e) { /* noop */ }
    return json({ exists: true, sent: false, error: 'send_failed' }, 502, req);
  }

  return json({ exists: true, sent: true }, 200, req);
});
