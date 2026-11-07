-- La reserva publica: dos puertas, la misma cerradura. PROPUESTA del frente Portal.
--
-- POR QUE. crear_cita_publica ya exige el captcha y fuerza el canal web para anon, pero
-- crear_cita_publica_cadena no. Comprobado contra produccion el 6 nov 2026: con dos servicios y sin
-- token, la RPC pasa de largo y llega a validar la hora, mientras que la de un servicio contesta
-- «La verificacion de seguridad es obligatoria». Y como acepta `p_canal` de quien llama, un anonimo
-- con p_canal='whatsapp' tambien se salta el limite por IP y el tope de reservas por hora.
--
-- Ademas, tres fallos que ve la clienta, en las dos puertas:
--   * Salon con senal y sin pasarela: la cita nace 'pendiente' con un pago imposible, y a los 15
--     minutos expirar_citas_sin_senal la cancela sin que nadie se lo diga. Sin pasarela no se puede
--     cobrar, asi que no se pide senal (el servidor ya no cobra en la cuenta de la plataforma).
--   * La senal no se podia pagar desde el portal: el token existe (tg_acunar_enlace_pago) pero solo
--     llegaba por WhatsApp. Ahora vuelve en la respuesta y el portal abre el pago al momento.
--   * El portal manda p_consiente_ia=false a quien no marca la casilla, y las RPC lo escribian:
--     cada reserva web le revocaba el permiso a una clienta que lo tenia. Quitarlo se hace desde
--     /app/cita, de forma expresa. Reservar no lo quita.
--
-- COMO. Sin tocar los cuerpos: mismo patron que crear_cita_publica -> _interna. La cadena pasa a
-- _interna y delante va una envoltura, asi esto no choca con quien esta cambiando la validacion.
-- Las agentes de WhatsApp y voz entran con service_role: conservan su canal y no pasan por captcha.

create or replace function public.negocio_cobra_online(p_negocio_id text)
returns boolean
language sql
stable
set search_path to 'public'
as $fn$
  -- Lo mismo que mira stripeParaNegocio() en el edge, mas Redsys. Si cambia uno, cambia el otro.
  select exists (
    select 1 from public.negocio_pasarela p
     where p.negocio_id = p_negocio_id
       and (p.stripe_account_id is not null or (p.proveedor = 'redsys' and p.redsys_fuc is not null))
  ) or public.pasarela_stripe_secret(p_negocio_id) is not null;
$fn$;

create or replace function public.consentimiento_ia_portal(p_negocio_id text, p_telefono text, p_consiente boolean)
returns boolean
language sql
stable
set search_path to 'public'
as $fn$
  select coalesce(p_consiente, false) or coalesce((
    select c.consiente_ia from public.clientes c
     where c.negocio_id = p_negocio_id
       and public.normalizar_telefono(c.telefono) = public.normalizar_telefono(p_telefono)
     limit 1), false);
$fn$;

-- Lo ultimo de una reserva publica: que hacer con la senal que han calculado las internas.
create or replace function public.reserva_publica_terminar(p_negocio_id text, p_reserva jsonb)
returns jsonb
language plpgsql
set search_path to 'public'
as $fn$
declare
  v_cita uuid := (p_reserva->>'cita_id')::uuid;
  v_grupo uuid := (p_reserva->>'grupo_id')::uuid;
  v_estado text;
begin
  if not coalesce((p_reserva->>'deposito_requerido')::boolean, false) then
    return p_reserva;
  end if;

  if public.negocio_cobra_online(p_negocio_id) and public.plan_incluye(p_negocio_id, 'senales') then
    return p_reserva || jsonb_build_object('pago_token', public.enlace_pago_token(v_cita));
  end if;

  v_estado := case when (select r.confirmacion_manual from public.reglas_reserva(p_negocio_id) r)
                   then 'pendiente' else 'confirmada' end;

  update public.citas
     set deposito_requerido = false, deposito_importe = null, estado = v_estado, modificado_at = now()
   where negocio_id = p_negocio_id
     and (id = v_cita or (v_grupo is not null and grupo_id = v_grupo));

  return p_reserva || jsonb_build_object('deposito_requerido', false, 'deposito_importe', 0, 'estado', v_estado);
end;
$fn$;

alter function public.crear_cita_publica_cadena(text, uuid[], uuid, timestamptz, text, text, text, text, boolean, text, text)
  rename to crear_cita_publica_cadena_interna;

create or replace function public.crear_cita_publica_cadena(
  p_slug text, p_servicio_ids uuid[], p_profesional_id uuid, p_inicio timestamp with time zone,
  p_nombre text, p_telefono text, p_email text default null::text, p_notas text default null::text,
  p_consiente_ia boolean default false, p_captcha_token text default null::text, p_canal text default 'web'::text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_negocio text;
  v_captcha_exigido boolean;
  v_publica boolean := coalesce(auth.role(), '') = 'anon';
  v_canal text := case when coalesce(auth.role(), '') = 'anon' then 'web'
                       when p_canal in ('web','whatsapp','agente_voz','asistente_ia') then p_canal
                       else 'web' end;
begin
  select negocio_id, coalesce(captcha_activo, false)
    into v_negocio, v_captcha_exigido
    from public.negocio_portal
   where slug = p_slug and portal_activo = true;
  if v_negocio is null then raise exception 'Portal no disponible'; end if;

  if not public.negocio_con_acceso(v_negocio) then
    raise exception 'El servicio de reserva online no esta disponible temporalmente para este salon. Por favor, contacta directamente con el establecimiento.';
  end if;

  if v_publica and v_captcha_exigido and coalesce(length(trim(p_captcha_token)), 0) = 0 then
    raise exception 'La verificación de seguridad es obligatoria. Por favor, inténtalo de nuevo.';
  end if;

  -- El token lo consume la interna, y tambien aplica el limite por IP: el canal ya no se puede falsear.
  return public.reserva_publica_terminar(v_negocio, public.crear_cita_publica_cadena_interna(
    p_slug, p_servicio_ids, p_profesional_id, p_inicio, p_nombre, p_telefono, p_email, p_notas,
    public.consentimiento_ia_portal(v_negocio, p_telefono, p_consiente_ia), p_captcha_token, v_canal));
end;
$fn$;

create or replace function public.crear_cita_publica(
  p_slug text, p_servicio_id uuid, p_profesional_id uuid, p_inicio timestamp with time zone,
  p_nombre text, p_telefono text, p_email text default null::text, p_notas text default null::text,
  p_consiente_ia boolean default false, p_captcha_token text default null::text, p_canal text default 'web'::text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_negocio text;
  v_captcha_exigido boolean;
  v_ip text;
  v_publica boolean := coalesce(auth.role(), '') = 'anon';
  v_canal text := case when coalesce(auth.role(), '') = 'anon' then 'web'
                       when p_canal in ('web','whatsapp','agente_voz','asistente_ia') then p_canal
                       else 'web' end;
begin
  select negocio_id, coalesce(captcha_activo, false)
    into v_negocio, v_captcha_exigido
  from public.negocio_portal
  where slug = p_slug and portal_activo = true;

  if v_negocio is null then raise exception 'Portal no disponible'; end if;

  if v_publica then
    v_ip := public.request_ip();
    if not public.rate_limit_ok('crear_cita_publica_ip', v_ip, 5, interval '1 minute') then
      raise exception 'Demasiados intentos desde esta conexión. Por favor, espera un minuto o contacta con el salón.';
    end if;
    if v_captcha_exigido then
      if p_captcha_token is null or length(trim(p_captcha_token)) = 0 then
        raise exception 'La verificación de seguridad es obligatoria. Por favor, inténtalo de nuevo.';
      end if;
      if not public.consumir_captcha_token(p_captcha_token) then
        raise exception 'La verificación de seguridad ha caducado o no es válida. Por favor, inténtalo de nuevo.';
      end if;
    end if;
  end if;

  -- El token ya se ha consumido aquí. La interna recibe NULL para no consumirlo dos veces.
  return public.reserva_publica_terminar(v_negocio, public.crear_cita_publica_interna(
    p_slug, p_servicio_id, p_profesional_id, p_inicio, p_nombre, p_telefono,
    p_email, p_notas, public.consentimiento_ia_portal(v_negocio, p_telefono, p_consiente_ia), null, v_canal
  ));
end;
$fn$;

-- Se fian de su parametro a proposito: solo las llaman otras definer.
revoke all on function public.negocio_cobra_online(text) from public, anon, authenticated;
revoke all on function public.consentimiento_ia_portal(text, text, boolean) from public, anon, authenticated;
revoke all on function public.reserva_publica_terminar(text, jsonb) from public, anon, authenticated;
revoke all on function public.crear_cita_publica_cadena_interna(text, uuid[], uuid, timestamptz, text, text, text, text, boolean, text, text) from public, anon, authenticated;
grant execute on function public.negocio_cobra_online(text) to service_role;
grant execute on function public.consentimiento_ia_portal(text, text, boolean) to service_role;
grant execute on function public.reserva_publica_terminar(text, jsonb) to service_role;
grant execute on function public.crear_cita_publica_cadena_interna(text, uuid[], uuid, timestamptz, text, text, text, text, boolean, text, text) to service_role;

-- Portal publico: es la puerta anonima de la reserva. El negocio sale del slug y se defiende con
-- captcha, limite por IP y topes por telefono y por salon. Ya estaba en la lista blanca de anon.
revoke all on function public.crear_cita_publica_cadena(text, uuid[], uuid, timestamptz, text, text, text, text, boolean, text, text) from public;
grant execute on function public.crear_cita_publica_cadena(text, uuid[], uuid, timestamptz, text, text, text, text, boolean, text, text) to anon, authenticated, service_role;

comment on function public.crear_cita_publica_cadena(text, uuid[], uuid, timestamptz, text, text, text, text, boolean, text, text) is
  'Reserva anonima de varios servicios. Misma cerradura que crear_cita_publica: captcha si el salon lo pide, canal web para anon y sin senal si no hay pasarela.';
comment on function public.negocio_cobra_online(text) is
  'El salon tiene pasarela con la que cobrar. Espejo de stripeParaNegocio() en el edge. Solo para otras definer.';

notify pgrst, 'reload schema';
