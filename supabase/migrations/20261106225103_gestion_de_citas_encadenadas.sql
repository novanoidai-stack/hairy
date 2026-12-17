-- Gestionar una visita de varios servicios. PROPUESTA del frente Portal.
--
-- POR QUE. El portal crea una cita por servicio con grupo_id comun, pero la pagina de gestion solo
-- veia y tocaba la primera:
--   * Cancelar «Color + Secado» cancelaba el color y dejaba el secado en la agenda, sin clienta.
--   * Cambiar de dia movia el primer tramo y dejaba el resto en la hora vieja: una cadena rota.
--   * La clienta solo veia el primer servicio, y no podia pagar una senal pendiente desde su cita.
--
-- COMO. cita_publica devuelve la visita entera y el token de pago. cancelar_cita_publica cancela
-- todos los tramos de la clienta. Mover una cadena necesita excluir varios tramos en validar_reserva,
-- que no se reescribe a ojo: de momento modificar_cita_publica lo rechaza y el portal no ofrece ese
-- boton. Es mejor pedir que llame que romperle la agenda al salon.
--
-- Los grupos de personas comparten grupo_id, pero solo la primera lleva cliente_id: al filtrar por
-- la clienta, cancelar la suya no cancela las de las demas.

create or replace function public.cita_publica(p_slug text, p_cita_id uuid, p_telefono text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_negocio text;
  v_cita    record;
  v_tramos  jsonb;
  v_token   text;
begin
  select negocio_id into v_negocio
  from public.negocio_portal
  where slug = p_slug and portal_activo = true;
  if v_negocio is null then
    return jsonb_build_object('ok', false, 'motivo', 'portal');
  end if;

  select c.id, c.estado, c.inicio, c.fin, c.servicio_id, c.profesional_id, c.grupo_id,
         c.cliente_id, cl.consiente_ia,
         coalesce(c.es_oferta_espera, false) as es_oferta_espera,
         coalesce(c.deposito_requerido, false) as deposito_requerido,
         coalesce(c.deposito_pagado, false) as deposito_pagado,
         coalesce(s.nombre, '')            as servicio,
         coalesce(s.cancelacion_horas, 24) as cancelacion_horas,
         coalesce(pr.nombre, '')           as profesional,
         coalesce(np.nombre_publico, '')   as salon
    into v_cita
  from public.citas c
  join public.clientes cl       on cl.id = c.cliente_id
  join public.negocio_portal np on np.negocio_id = c.negocio_id
  left join public.servicios s     on s.id = c.servicio_id
  left join public.profesionales pr on pr.id = c.profesional_id
  where c.id = p_cita_id and c.negocio_id = v_negocio
    and public.normalizar_telefono(cl.telefono) = public.normalizar_telefono(p_telefono);

  if v_cita.id is null then
    return jsonb_build_object('ok', false, 'motivo', 'no_encontrada');
  end if;

  if v_cita.grupo_id is not null then
    select jsonb_agg(jsonb_build_object(
             'cita_id', t.id, 'servicio_id', t.servicio_id, 'servicio', coalesce(s.nombre, ''),
             'inicio', t.inicio, 'fin', t.fin) order by t.orden_en_grupo nulls first, t.inicio)
      into v_tramos
      from public.citas t
      left join public.servicios s on s.id = t.servicio_id
     where t.grupo_id = v_cita.grupo_id and t.cliente_id = v_cita.cliente_id
       and t.estado <> 'cancelada';
  end if;

  if v_cita.deposito_requerido and not v_cita.deposito_pagado then
    select e.token into v_token
      from public.cita_pago_enlaces e
     where e.cita_id = p_cita_id and e.tipo = 'senal' and e.expira_at > now()
     order by e.created_at desc limit 1;
  end if;

  return jsonb_build_object(
    'ok', true,
    'cita_id', v_cita.id,
    'estado', v_cita.estado,
    'cliente_id', v_cita.cliente_id,
    'consiente_ia', v_cita.consiente_ia,
    'servicio_id', v_cita.servicio_id,
    'servicio', v_cita.servicio,
    'profesional_id', v_cita.profesional_id,
    'profesional', v_cita.profesional,
    'inicio', v_cita.inicio,
    'fin', v_cita.fin,
    'salon', v_cita.salon,
    'slug', p_slug,
    'es_oferta_espera', v_cita.es_oferta_espera,
    'deposito_requerido', v_cita.deposito_requerido,
    'deposito_pagado', v_cita.deposito_pagado,
    'cancelable', (v_cita.estado in ('pendiente','confirmada') and v_cita.inicio > now()),
    'cancelacion_horas', v_cita.cancelacion_horas,
    'fuera_de_plazo', (v_cita.inicio < now() + make_interval(hours => v_cita.cancelacion_horas)),
    'tramos', coalesce(v_tramos, '[]'::jsonb),
    'pago_token', v_token
  );
end;
$fn$;

create or replace function public.cancelar_cita_publica(
  p_slug text, p_cita_id uuid, p_telefono text, p_motivo text default null::text, p_canal text default 'web'::text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_negocio text;
  v_cita    record;
  v_horas   int;
  v_fuera   boolean;
begin
  select negocio_id into v_negocio
  from public.negocio_portal
  where slug = p_slug and portal_activo = true;
  if v_negocio is null then raise exception 'Portal no disponible'; end if;

  select c.id, c.estado, c.inicio, c.grupo_id, c.cliente_id, coalesce(s.cancelacion_horas, 24) as cancelacion_horas
    into v_cita
  from public.citas c
  join public.clientes cl on cl.id = c.cliente_id
  left join public.servicios s on s.id = c.servicio_id
  where c.id = p_cita_id and c.negocio_id = v_negocio
    and public.normalizar_telefono(cl.telefono) = public.normalizar_telefono(p_telefono);
  if v_cita.id is null then raise exception 'Cita no encontrada'; end if;
  if v_cita.estado not in ('pendiente','confirmada') then raise exception 'La cita no se puede cancelar'; end if;
  if v_cita.inicio <= now() then raise exception 'La cita ya ha pasado'; end if;

  v_horas := v_cita.cancelacion_horas;
  v_fuera := v_cita.inicio < now() + make_interval(hours => v_horas);

  update public.citas
    set estado = 'cancelada',
        cancelado_por = case when coalesce(nullif(trim(p_canal),''),'web') in ('web','whatsapp','agente_voz','asistente_ia') then p_canal else 'web' end,
        motivo_cancelacion = left(nullif(trim(p_motivo), ''), 300),
        modificado_at = now()
  where negocio_id = v_negocio
    and (id = p_cita_id
         or (v_cita.grupo_id is not null and grupo_id = v_cita.grupo_id
             and cliente_id = v_cita.cliente_id and estado in ('pendiente','confirmada')));

  return jsonb_build_object(
    'ok', true,
    'cita_id', p_cita_id,
    'estado', 'cancelada',
    'fuera_de_plazo', v_fuera,
    'cancelacion_horas', v_horas
  );
end;
$fn$;

alter function public.modificar_cita_publica(text, uuid, text, timestamptz, uuid, text)
  rename to modificar_cita_publica_interna;

create or replace function public.modificar_cita_publica(
  p_slug text, p_cita_id uuid, p_telefono text, p_nuevo_inicio timestamp with time zone,
  p_nuevo_profesional_id uuid default null::uuid, p_canal text default 'web'::text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $fn$
begin
  -- Solo si el telefono casa: a quien no es la clienta no se le cuenta como es su cita.
  if exists (
    select 1
      from public.citas c
      join public.clientes cl on cl.id = c.cliente_id
      join public.citas o on o.grupo_id = c.grupo_id and o.id <> c.id
                         and o.cliente_id = c.cliente_id and o.estado in ('pendiente','confirmada')
     where c.id = p_cita_id
       and public.normalizar_telefono(cl.telefono) = public.normalizar_telefono(p_telefono)
  ) then
    raise exception 'Esta visita tiene varios servicios. Para cambiarla, llama al salon.';
  end if;

  return public.modificar_cita_publica_interna(p_slug, p_cita_id, p_telefono, p_nuevo_inicio, p_nuevo_profesional_id, p_canal);
end;
$fn$;

revoke all on function public.modificar_cita_publica_interna(text, uuid, text, timestamptz, uuid, text) from public, anon, authenticated;
grant execute on function public.modificar_cita_publica_interna(text, uuid, text, timestamptz, uuid, text) to service_role;

-- Portal publico: la clienta prueba que la cita es suya con el telefono, igual que antes. El negocio
-- sale del slug. Ya estaba en la lista blanca de anon.
revoke all on function public.modificar_cita_publica(text, uuid, text, timestamptz, uuid, text) from public;
grant execute on function public.modificar_cita_publica(text, uuid, text, timestamptz, uuid, text) to anon, authenticated, service_role;

comment on function public.modificar_cita_publica(text, uuid, text, timestamptz, uuid, text) is
  'Mover una cita desde su enlace. Prueba de propiedad: el telefono. Una visita de varios servicios no se mueve por aqui hasta que validar_reserva sepa excluir la cadena entera.';

notify pgrst, 'reload schema';
