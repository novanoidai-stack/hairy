// Edge Function: abrir-invitacion
// La pagina donde alguien a quien han invitado a un equipo elige su contrasena (web/restablecer.html).
//   { codigo }              -> { ok, correo, negocio }   solo mira: abrir el enlace no lo gasta
//   { codigo, contrasena }  -> { ok, correo }            la guarda, y el enlace deja de valer
// Si no: { error } con no_valida, caducada, usada, weak_password o no_guardada.
//
// Publica a proposito: quien llega aqui todavia no puede entrar. Lo que la protege es la firma del codigo
// (shared/invitacion.ts), que solo sale en el correo de esa persona, y que la cuenta siga sin estrenar.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { claveServicio } from '../shared/claveServicio.ts';
import { leerInvitacion } from '../shared/invitacion.ts';
import { corsPublico as cors } from '../shared/origenes.ts';

const json = (cuerpo: unknown, status: number, req: Request) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...cors(req), 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, req);

  const pedido = await req.json().catch(() => null) as { codigo?: unknown; contrasena?: unknown } | null;
  const invitacion = await leerInvitacion(typeof pedido?.codigo === 'string' ? pedido.codigo.slice(0, 200) : '');
  if ('error' in invitacion) return json({ error: invitacion.error }, 400, req);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, claveServicio(), { auth: { autoRefreshToken: false, persistSession: false } });
  const { data, error } = await admin.auth.admin.getUserById(invitacion.cuenta);
  // Si le han retirado el acceso, la cuenta ya no existe y el enlace tampoco vale.
  if (error && error.status !== 404) {
    console.error('leer_cuenta', error.message);
    return json({ error: 'no_guardada' }, 500, req);
  }
  const cuenta = data?.user;
  if (!cuenta?.email) return json({ error: 'no_valida' }, 400, req);
  if (cuenta.email_confirmed_at) return json({ error: 'usada' }, 409, req);

  if (pedido?.contrasena === undefined) {
    const { data: perfil } = await admin.from('profiles').select('negocio_id').eq('id', cuenta.id).maybeSingle();
    const { data: portal } = perfil?.negocio_id
      ? await admin.from('negocio_portal').select('nombre_publico').eq('negocio_id', perfil.negocio_id).maybeSingle()
      : { data: null };
    return json({ ok: true, correo: cuenta.email, negocio: portal?.nombre_publico ?? null }, 200, req);
  }

  const contrasena = pedido.contrasena;
  // 72 es el maximo de GoTrue.
  if (typeof contrasena !== 'string' || contrasena.length < 8 || contrasena.length > 72) return json({ error: 'weak_password' }, 400, req);
  const { error: fallo } = await admin.auth.admin.updateUserById(cuenta.id, { password: contrasena, email_confirm: true });
  if (fallo) {
    console.error('guardar_contrasena', fallo.message);
    return json({ error: 'no_guardada' }, 500, req);
  }
  return json({ ok: true, correo: cuenta.email }, 200, req);
});
