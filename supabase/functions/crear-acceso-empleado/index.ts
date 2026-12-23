// Edge Function: crear-acceso-empleado
// Gestiona las cuentas de acceso del equipo de un salon: invitar, reenviar la
// invitacion y retirar el acceso. Solo owner/admin (Propietario/Direccion)
// pueden llamarla; retirar accesos es solo del Propietario (RN-EQ-041).
// Nunca crea Propietarios. Usa la Admin API con la service_role (jamas en el
// cliente) y envia correos branded por SMTP de Hostinger.
//
// Cuerpo (POST JSON):
//   { accion?: 'invitar', email, nombre, rol, profesional_id?, crear_ficha? }
//   { accion: 'reenviar', target_id }
//   { accion: 'revocar',  target_id }
// Sin `accion` se asume 'invitar' (compatibilidad con las llamadas antiguas).
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { SMTPClient } from 'https://deno.land/x/denomailer@1.6.0/mod.ts';
import { clavePublicable, claveServicio } from '../shared/claveServicio.ts';
import { asunto, correo, correoContrasena, marcaDelNegocio, paginaContrasena, remitente, type MarcaCorreo } from '../shared/correoNegocio.ts';
import { DIAS_INVITACION, firmarInvitacion } from '../shared/invitacion.ts';
import { corsPublico as cors } from '../shared/origenes.ts';

function json(body: unknown, status: number, req: Request) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json' } });
}

// El motivo tecnico se queda en los registros: la pantalla solo necesita el codigo.
function fallo(codigo: string, status: number, req: Request, causa?: string) {
  console.error(codigo, causa || 'sin detalle');
  return json({ error: codigo }, status, req);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLES_PERMITIDOS = ['admin', 'recepcion', 'employee'];
const COLORES_FICHA = ['#D83A00', '#c0260a', '#ec4899', '#f59e0b', '#10b981', '#06b6d4', '#3b82f6'];

async function enviarCorreo(o: { marca: MarcaCorreo; to: string; subject: string; html: string }): Promise<string | null> {
  const host = Deno.env.get('SMTP_HOST') || Deno.env.get('EMAIL_HOST') || 'smtp.hostinger.com';
  const port = Number(Deno.env.get('SMTP_PORT') || Deno.env.get('EMAIL_PORT') || '465');
  const usr = Deno.env.get('SMTP_USER') || Deno.env.get('EMAIL_USER');
  const pass = Deno.env.get('SMTP_PASS') || Deno.env.get('EMAIL_PASS');
  if (!usr || !pass) return 'smtp_not_configured';
  const from = remitente(o.marca, Deno.env.get('SMTP_FROM') || Deno.env.get('EMAIL_FROM') || usr);
  const client = new SMTPClient({ connection: { hostname: host, port, tls: true, auth: { username: usr, password: pass } } });
  try {
    await client.send({ from, to: o.to, subject: o.subject, html: o.html });
    await client.close();
    return null;
  } catch (e) {
    console.error('smtp_error', String(e));
    try { await client.close(); } catch (_e) { /* noop */ }
    return 'send_failed';
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, req);

  let payload: Record<string, unknown> = {};
  try {
    payload = await req.json();
  } catch (_e) {
    return json({ error: 'bad_json' }, 400, req);
  }

  const accion = String(payload.accion || 'invitar');

  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
  const SERVICE_ROLE = claveServicio();
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // ---- Identificar y autorizar al solicitante (owner/admin de su negocio) ----
  const authHeader = req.headers.get('Authorization') || '';
  const caller = createClient(SUPABASE_URL, clavePublicable(), {
    global: { headers: { Authorization: authHeader } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: callerAuth } = await caller.auth.getUser();
  const callerUser = callerAuth?.user;
  if (!callerUser) return json({ error: 'not_authenticated' }, 401, req);

  const { data: callerProfile } = await admin
    .from('profiles')
    .select('role, negocio_id')
    .eq('id', callerUser.id)
    .maybeSingle();

  if (!callerProfile || !['owner', 'admin'].includes(callerProfile.role)) {
    return json({ error: 'not_authorized' }, 403, req);
  }
  if (!callerProfile.negocio_id) return json({ error: 'no_negocio' }, 400, req);
  const negocioId = callerProfile.negocio_id as string;

  // El salon demo es un escaparate compartido: no se tocan sus cuentas.
  if (negocioId === 'demo_salon_001') return json({ error: 'demo_no_permitido' }, 403, req);

  // ¿Puede este salon tener otra cuenta de acceso, y con que plan nacería?
  // La regla vive ENTERA en la base de datos (evaluar_alta_de_acceso) para que
  // la pantalla de Accesos pueda preguntar exactamente lo mismo antes de
  // ense~ar el boton, en vez de que cada lado tenga su propia version.
  // Se pide siempre, aunque solo la use 'invitar': el resto de acciones tambien
  // necesitan el plan del titular y asi es una sola ida y vuelta.
  const { data: altaRaw } = await admin.rpc('evaluar_alta_de_acceso', { p_negocio_id: negocioId });
  const alta = (altaRaw ?? {}) as {
    ok?: boolean;
    motivo?: string | null;
    detalle?: string | null;
    plan?: string;
    ia_nivel?: string;
  };

  // Datos del salon para el correo.
  const [{ data: portal }, marca] = await Promise.all([
    admin.from('negocio_portal').select('nombre_publico').eq('negocio_id', negocioId).maybeSingle(),
    marcaDelNegocio(admin, negocioId),
  ]);
  const salon = portal?.nombre_publico || 'tu negocio';
  const origen = req.headers.get('origin');
  // El enlace lo firmamos nosotros: el de Supabase caduca en una hora (shared/invitacion.ts).
  const correoInvitacion = async (cuenta: string, nombre: string) =>
    correo({
      marca,
      titulo: `Únete al equipo de ${salon}`,
      texto: `${nombre ? `Hola, ${nombre}. ` : ''}Ya tienes tu cuenta${marca.propia ? '' : ` en Mecha para trabajar con ${salon}`}. Elige tu contraseña y entrarás siempre con este correo.`,
      boton: 'Elegir mi contraseña',
      enlace: paginaContrasena(marca, origen, `invitacion=${await firmarInvitacion(cuenta)}`),
      aviso: `El enlace vale ${DIAS_INVITACION} días. Si caduca, pide que te lo reenvíen.`,
    });

  // -------------------------------------------------------------------------
  // REENVIAR: otra invitacion para quien no llego a entrar, o un enlace para cambiar la contrasena
  // -------------------------------------------------------------------------
  if (accion === 'reenviar') {
    const targetId = String(payload.target_id || '');
    if (!targetId) return json({ error: 'missing_target' }, 400, req);

    const { data: target } = await admin
      .from('profiles')
      .select('id, email, nombre, negocio_id')
      .eq('id', targetId)
      .maybeSingle();
    if (!target) return json({ error: 'target_not_found' }, 404, req);
    if (target.negocio_id !== negocioId) return json({ error: 'cross_tenant' }, 403, req);

    const { data: cuenta, error: cuentaErr } = await admin.auth.admin.getUserById(targetId);
    if (cuentaErr || !cuenta?.user) return fallo('link_failed', 400, req, cuentaErr?.message);

    let html: string;
    if (cuenta.user.email_confirmed_at) {
      const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({ type: 'recovery', email: target.email });
      if (linkErr || !linkData?.properties?.hashed_token) {
        return fallo('link_failed', 400, req, linkErr?.message);
      }
      html = correoContrasena({
        marca,
        origen,
        testigo: linkData.properties.hashed_token,
        texto: `${target.nombre ? `Hola, ${target.nombre}. ` : ''}Con este enlace pones una contraseña nueva para entrar en ${salon}.`,
        aviso: 'Si caduca, pide otro en la pantalla de entrar, en «¿Olvidaste tu contraseña?».',
      });
    } else {
      html = await correoInvitacion(targetId, target.nombre || '');
    }

    const err = await enviarCorreo({ marca, to: target.email, subject: asunto(`Tu acceso a ${salon}`), html });
    if (err === 'smtp_not_configured') return json({ error: 'smtp_not_configured' }, 500, req);
    if (err) return json({ error: 'send_failed' }, 502, req);

    return json({ ok: true, reenviado: true, email: target.email }, 200, req);
  }

  // -------------------------------------------------------------------------
  // REVOCAR: retirar el acceso al software (la ficha del profesional se queda)
  // -------------------------------------------------------------------------
  if (accion === 'revocar') {
    if (callerProfile.role !== 'owner') return json({ error: 'solo_propietario' }, 403, req);
    const targetId = String(payload.target_id || '');
    if (!targetId) return json({ error: 'missing_target' }, 400, req);
    if (targetId === callerUser.id) return json({ error: 'no_puedes_revocarte' }, 400, req);

    const { data: target } = await admin
      .from('profiles')
      .select('id, email, role, negocio_id')
      .eq('id', targetId)
      .maybeSingle();
    if (!target) return json({ error: 'target_not_found' }, 404, req);
    if (target.negocio_id !== negocioId) return json({ error: 'cross_tenant' }, 403, req);
    if (target.role === 'owner') return json({ error: 'no_se_revoca_propietario' }, 400, req);

    // La ficha del profesional NO se borra: su historial de citas sigue siendo del salon y solo suelta el
    // vinculo con la cuenta. Todo va en una sola llamada porque quien ya habia dado una cita o movido stock
    // no se podia borrar a mano: o fallaba, o se quedaba el correo ocupado y no habia forma de volver a invitarle.
    const { error: errBorrar } = await admin.rpc('borrar_cuenta_datos', { p_user_id: targetId });
    if (errBorrar) return fallo('delete_failed', 500, req, errBorrar.message);

    return json({ ok: true, revocado: true, email: target.email }, 200, req);
  }

  // -------------------------------------------------------------------------
  // INVITAR (por defecto)
  // -------------------------------------------------------------------------
  if (accion !== 'invitar') return json({ error: 'accion_no_valida' }, 400, req);

  // La puerta. Antes aqui no se miraba ni el modo de acceso del salon, ni el
  // plan, ni si la prueba habia caducado, ni cuantas cuentas habia ya.
  //
  // Ojo con lo que NO se bloquea: 'reenviar' y sobre todo 'revocar' siguen
  // funcionando pase lo que pase. Retirar una cuenta suelta es justo como un
  // salon en modo compartido resuelve el conflicto, y dejarlo bloqueado seria
  // encerrarlo en el problema.
  if (alta.ok !== true) {
    const motivo = alta.motivo || 'alta_no_permitida';
    // 402 = "esto va de dinero" (plan o suscripcion); 409 = "tu configuracion
    // actual lo impide" (modo de acceso, tope de cuentas).
    const status = motivo === 'plan_sin_equipo' || motivo === 'suscripcion_inactiva' ? 402 : 409;
    return json({ error: motivo, detalle: alta.detalle ?? null }, status, req);
  }

  const email = String(payload.email || '').trim().toLowerCase();
  const nombre = String(payload.nombre || '').trim();
  const rol = String(payload.rol || '').trim();
  const profesionalId = payload.profesional_id ? String(payload.profesional_id) : '';
  const crearFicha = payload.crear_ficha === true;

  if (!email || !EMAIL_RE.test(email)) return json({ error: 'invalid_email' }, 400, req);
  if (!nombre) return json({ error: 'missing_nombre' }, 400, req);
  if (!ROLES_PERMITIDOS.includes(rol)) return json({ error: 'invalid_role' }, 400, req);

  // Si se pide vincular una ficha, tiene que ser de este salon y estar libre.
  if (profesionalId) {
    const { data: ficha } = await admin
      .from('profesionales')
      .select('id, negocio_id, profile_id')
      .eq('id', profesionalId)
      .maybeSingle();
    if (!ficha || ficha.negocio_id !== negocioId) return json({ error: 'ficha_no_encontrada' }, 404, req);
    if (ficha.profile_id) return json({ error: 'ficha_ya_vinculada' }, 409, req);
  }

  // El plan (y desde el 7 ago 2026, el addon de IA) los contrata el SALON: el
  // equipo hereda los del TITULAR.
  //
  // Antes esto era una consulta con `.eq('role','owner')` escrita aqui, y el 30
  // ago 2026 habia CINCO salones sin ninguna fila con ese rol: la consulta no
  // fallaba, devolvia vacio, y el invitado nacia con plan 'free' -- entraba al
  // software y no veia nada. Ahora lo resuelve titular_del_negocio() dentro de
  // evaluar_alta_de_acceso(), que nunca devuelve vacio si el salon tiene cuentas.
  const planHeredado = alta.plan || 'free';
  const iaNivelHeredado = alta.ia_nivel || 'ninguna';

  const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
    type: 'invite',
    email,
    // `invitado_al_equipo` lo mira handle_new_user: sin eso le naceria un negocio propio.
    options: { data: { nombre, invitado_al_equipo: true } },
  });

  if (linkErr || !linkData?.user) {
    const m = (linkErr?.message || '').toLowerCase();
    if (m.includes('already') || m.includes('registered') || m.includes('exists')) {
      return json({ error: 'email_exists' }, 409, req);
    }
    return fallo('create_failed', 400, req, linkErr?.message);
  }

  const user = linkData.user;
  // GoTrue no da error si la cuenta ya existia y nadie la ha estrenado: puede ser la invitacion de otro
  // negocio, y ni se toca ni se deshace.
  const { data: previo, error: previoErr } = await admin.from('profiles').select('id').eq('id', user.id).maybeSingle();
  if (previo) return json({ error: 'email_exists' }, 409, req);
  if (previoErr) return fallo('create_failed', 500, req, previoErr.message);

  const deshacer = async () => {
    await admin.from('profiles').delete().eq('id', user.id);
    await admin.auth.admin.deleteUser(user.id).catch(() => {});
  };

  // Primero el perfil y despues el correo: quien lo abre al momento ya tiene donde entrar.
  const { error: pErr } = await admin.from('profiles').insert({
    id: user.id,
    email,
    nombre,
    negocio_id: negocioId,
    role: rol,
    plan: planHeredado,
    ia_nivel: iaNivelHeredado,
  });

  if (pErr) {
    await deshacer();
    return fallo('profile_failed', 500, req, pErr.message);
  }

  const errCorreo = await enviarCorreo({ marca, to: email, subject: asunto(`Únete al equipo de ${salon}`), html: await correoInvitacion(user.id, nombre) });
  if (errCorreo) {
    // Sin correo enviado no hay invitacion: se deshace para poder reintentar.
    await deshacer();
    if (errCorreo === 'smtp_not_configured') return json({ error: 'smtp_not_configured' }, 500, req);
    return json({ error: 'send_failed' }, 502, req);
  }

  // Vinculo con la ficha del profesional: se hace AQUI, no al guardar el
  // formulario. Antes, si el propietario cerraba el modal sin guardar, quedaba
  // una cuenta suelta sin ficha y una ficha sin cuenta.
  // Si la ficha no se puede crear/vincular, la invitacion NO se cae (el correo
  // ya salio), pero hay que decirlo: si no, queda una cuenta que entra al
  // software y no tiene columna en la agenda, y nadie se entera hasta que
  // alguien intenta darle una cita.
  let fichaVinculada = profesionalId || '';
  let avisoFicha: string | null = null;
  if (profesionalId) {
    const { error: linkFichaErr } = await admin
      .from('profesionales')
      .update({ profile_id: user.id, email })
      .eq('id', profesionalId)
      .eq('negocio_id', negocioId);
    if (linkFichaErr) {
      console.error('link_ficha_failed', linkFichaErr.message);
      avisoFicha = 'ficha_no_vinculada';
    }
  } else if (crearFicha && rol === 'employee') {
    // Un profesional sin ficha no tiene columna en la agenda: no se le pueden
    // dar citas. Se crea junto con el acceso.
    const { count } = await admin
      .from('profesionales')
      .select('id', { count: 'exact', head: true })
      .eq('negocio_id', negocioId);
    const { data: nuevaFicha, error: fichaErr } = await admin
      .from('profesionales')
      .insert({
        negocio_id: negocioId,
        nombre,
        email,
        profile_id: user.id,
        color: COLORES_FICHA[(count ?? 0) % COLORES_FICHA.length],
      })
      .select('id')
      .maybeSingle();
    if (fichaErr) {
      console.error('crear_ficha_failed', fichaErr.message);
      // El tope de 15 fichas activas lo pone la base de datos: se distingue
      // para poder explicarlo, en vez de soltar un "no se pudo" generico.
      avisoFicha = fichaErr.message.includes('limite_profesionales')
        ? 'ficha_limite'
        : 'ficha_no_creada';
    } else if (nuevaFicha) fichaVinculada = nuevaFicha.id;
  }

  return json({
    ok: true,
    user_id: user.id,
    email,
    invited: true,
    plan: planHeredado,
    ia_nivel: iaNivelHeredado,
    profesional_id: fichaVinculada || null,
    aviso: avisoFicha,
  }, 200, req);
});
