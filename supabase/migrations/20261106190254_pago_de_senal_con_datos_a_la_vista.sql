-- La pagina de pago de la senal no decia nada (H-6.2, H-10.6). Una clienta llegaba desde
-- WhatsApp a una pantalla sin importe, salon, servicio ni fecha, con marca ajena: parece un
-- fraude, y con un enlace caducado seguia ofreciendo pagar. Ademas pagaba sin saber el plazo
-- de cancelacion.
--
-- pago_info_publica ya existia, pero el importe salia de un pago pendiente que para la senal
-- no se crea hasta pulsar Pagar: habria dicho 0 €. El calculo pasa a senal_cita_cents(), que
-- usan la pantalla y el cobro: lo que se ensena y lo que se cobra no pueden diverger.

create or replace function public.senal_cita_cents(p_cita_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
declare
  v_cita public.citas;
  v_total int;
begin
  select * into v_cita from public.citas where id = p_cita_id;
  if not found then
    return 0;
  end if;

  if v_cita.grupo_id is not null then
    select coalesce(sum(public.importe_senal_servicio(c.servicio_id)), 0)
      into v_total from public.citas c where c.grupo_id = v_cita.grupo_id;
  elsif v_cita.deposito_importe is not null then
    v_total := round(v_cita.deposito_importe * 100)::int;
  elsif coalesce(v_cita.deposito_requerido, false) then
    v_total := public.importe_senal_servicio(v_cita.servicio_id);
  end if;

  return coalesce(v_total, 0);
end;
$fn$;

revoke all on function public.senal_cita_cents(uuid) from public, anon, authenticated;
grant execute on function public.senal_cita_cents(uuid) to service_role;

create or replace function public.requerir_senal_cita(p_cita_id uuid)
returns pagos
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_cita public.citas;
  v_cabecera uuid;
  v_total int;
  v_pago public.pagos;
begin
  select * into v_cita from public.citas where id = p_cita_id for update;
  if not found then raise exception 'cita_not_found'; end if;
  if auth.uid() is not null and v_cita.negocio_id is distinct from public.my_negocio_id_text() then
    raise exception 'cross_tenant';
  end if;

  v_total := public.senal_cita_cents(p_cita_id);
  v_cabecera := v_cita.id;
  if v_cita.grupo_id is not null then
    select id into v_cabecera from public.citas
      where grupo_id = v_cita.grupo_id
      order by orden_en_grupo nulls first, inicio limit 1 for update;
  end if;

  if exists (select 1 from public.citas where id = v_cabecera
             and (estado = 'cancelada' or inicio <= now())) then
    raise exception 'cita_no_reservable';
  end if;
  if coalesce(v_total, 0) <= 0 then return null; end if;

  if exists (select 1 from public.pagos where cita_id = v_cabecera and tipo = 'senal' and estado = 'pagado') then
    raise exception 'senal_ya_pagada';
  end if;

  select * into v_pago from public.pagos
    where cita_id = v_cabecera and tipo = 'senal' and estado = 'pendiente'
    limit 1 for update;
  if found then
    update public.pagos set importe_cents = v_total, updated_at = now()
      where id = v_pago.id returning * into v_pago;
  else
    insert into public.pagos (negocio_id, cita_id, cliente_id, tipo, importe_cents, estado)
    values (v_cita.negocio_id, v_cabecera, v_cita.cliente_id, 'senal', v_total, 'pendiente')
    returning * into v_pago;
  end if;
  return v_pago;
end;
$fn$;

create or replace function public.pago_info_publica(p_token text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_cita_id uuid;
  v_tipo text;
  v_cita public.citas;
  v_importe int;
  v_salon text;
  v_logo text;
  v_servicio text;
  v_cancelacion int;
  v_requiere_datos boolean;
  v_cli public.clientes;
  v_prop_activo boolean;
  v_prop_sug jsonb;
  v_fianza boolean;
  v_senal_pagada boolean := false;
begin
  select cita_id, tipo into v_cita_id, v_tipo
    from public.cita_pago_enlaces
    where token = p_token and expira_at > now()
    limit 1;
  if v_cita_id is null then
    return jsonb_build_object('ok', false, 'motivo', 'enlace_invalido');
  end if;

  select * into v_cita from public.citas where id = v_cita_id;
  if not found then
    return jsonb_build_object('ok', false, 'motivo', 'enlace_invalido');
  end if;

  select nullif(btrim(np.nombre_publico), ''), np.logo_url into v_salon, v_logo
    from public.negocio_portal np where np.negocio_id = v_cita.negocio_id;
  if v_salon is null then
    select nullif(btrim(p.nombre_negocio), '') into v_salon
      from public.profiles p where p.id = public.titular_del_negocio(v_cita.negocio_id);
  end if;

  select coalesce(s.nombre, ''), coalesce(s.cancelacion_horas, 24) into v_servicio, v_cancelacion
    from public.servicios s where s.id = v_cita.servicio_id;

  if v_tipo = 'senal' then
    -- Sin mirar pagos: el pendiente de la senal no existe hasta que se pulsa Pagar.
    v_importe := public.senal_cita_cents(v_cita_id);
    v_senal_pagada := coalesce(v_cita.deposito_pagado, false) or exists (
      select 1 from public.pagos g
       where g.tipo = 'senal' and g.estado in ('pagado', 'retenido')
         and g.cita_id in (select c.id from public.citas c
                            where c.id = v_cita_id
                               or (v_cita.grupo_id is not null and c.grupo_id = v_cita.grupo_id)));
  else
    -- Importe: el pago pendiente de ese tipo (si existe); si no, 0.
    select importe_cents into v_importe
      from public.pagos
      where cita_id = v_cita_id and tipo = v_tipo and estado = 'pendiente'
      order by created_at desc limit 1;
  end if;

  select * into v_cli from public.clientes where id = v_cita.cliente_id;
  v_requiere_datos := (v_cli.id is null)
    or coalesce(length(trim(v_cli.nombre)), 0) < 2
    or coalesce(length(public.normalizar_telefono(v_cli.telefono)), 0) < 7;

  -- S4.2: config de propinas del salon, para que la pagina publica pueda
  -- ofrecerla. El % se calcula sobre importe_cents (pendiente, pre-propina).
  select coalesce((config->>'propinasActivo')::boolean, false),
         coalesce(config->'propinasSugeridas', '[5,10,15]'::jsonb),
         coalesce(config->>'depositoModoFianza', 'cobro') = 'hold'
    into v_prop_activo, v_prop_sug, v_fianza
    from public.negocio_config where negocio_id = v_cita.negocio_id;

  return jsonb_build_object(
    'ok', true,
    'tipo', v_tipo,
    'salon', coalesce(v_salon, ''),
    'logo_url', v_logo,
    'servicio', coalesce(v_servicio, ''),
    'inicio', v_cita.inicio,
    'importe_cents', coalesce(v_importe, 0),
    'moneda', 'EUR',
    'estado', v_cita.estado,
    'cobrada', coalesce(v_cita.cobrada, false),
    'senal_pagada', v_senal_pagada,
    'fianza', coalesce(v_fianza, false),
    'cancelacion_horas', coalesce(v_cancelacion, 24),
    'requiere_datos', v_requiere_datos,
    'propinas_activo', coalesce(v_prop_activo, false),
    'propinas_sugeridas', coalesce(v_prop_sug, '[5,10,15]'::jsonb)
  );
end;
$fn$;

notify pgrst, 'reload schema';
