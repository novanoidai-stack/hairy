-- Una sola formula de comision, y sobre la ficha, no sobre la cuenta.
--
-- Habia cuatro calculos distintos y ninguno cuadraba con otro:
--
--   calcular_comisiones_periodo  (liquidaciones)
--   mi_jornada_resumen           (lo que ve la persona en Mi jornada)
--   equipo_jornada_ranking       (rendimiento del equipo)
--   equipo.web.tsx               (ingresos * pct en el navegador)
--
-- El de las liquidaciones, ademas, estaba mal por tres sitios:
--
--   * En modo "Sin IVA", que es el defecto, hacia  X - X/1.21: eso es la cuota de IVA, no la base.
--     Quien facturaba 1.000 EUR liquidaba sobre 173,55 EUR en vez de sobre 826,45 EUR.
--   * cobros.total_cents ya viene con el descuento restado y la propina sumada (410 de 411 cobros
--     reales cuadran asi). Restaba el descuento dos veces y metia la propina aunque
--     comisionPropinas estuviera apagado; encendido, la contaba dos veces.
--   * 1,21 fijo. En Canarias es IGIC: se usa config_fiscal.tipo_iva_defecto.
--
-- Mas lo que impedia usarlo:
--
--   * Se liquidaba contra profiles(id). En un salon con acceso compartido casi nadie tiene cuenta,
--     asi que a esas personas no se les podia liquidar. Ahora manda la ficha (comisiones.ficha_id)
--     y profesional_id pasa a ser opcional.
--   * liquidar_comision_periodo escribia estado 'calculada', que el check de la tabla no admite:
--     el boton de Equipo fallaba siempre.
--   * Dos periodos que se pisan pagaban lo mismo dos veces, y anular no dejaba volver a generar.
--   * marcar_liquidacion_pagada y anular_liquidacion no pedian ser gestor, y la RLS dejaba a
--     cualquier miembro del salon leer y cambiar las comisiones de los demas.
--
-- Las liquidaciones ya guardadas no se recalculan: hay una, pendiente y a 0 EUR.

alter table public.comisiones
  add column if not exists ficha_id uuid references public.profesionales(id) on delete set null;

alter table public.comisiones alter column profesional_id drop not null;

-- Borrar una cuenta no puede llevarse por delante lo que se le pago.
alter table public.comisiones drop constraint comisiones_profesional_id_fkey;
alter table public.comisiones add constraint comisiones_profesional_id_fkey
  foreign key (profesional_id) references public.profiles(id) on delete set null;

update public.comisiones c
   set ficha_id = (select pr.id from public.profesionales pr
                    where pr.profile_id = c.profesional_id and pr.negocio_id = c.negocio_id
                    order by pr.created_at limit 1)
 where c.ficha_id is null;

alter table public.comisiones drop constraint comisiones_periodo_unico;

create unique index if not exists comisiones_periodo_ficha_unico
  on public.comisiones (negocio_id, ficha_id, periodo_inicio, periodo_fin)
  where estado <> 'anulada';

create index if not exists comisiones_ficha_id_idx on public.comisiones (ficha_id);

drop policy if exists comisiones_negocio_all on public.comisiones;

-- Lectura: quien gestiona el salon, o la propia persona. Escribir, solo por las RPC de abajo.
create policy comisiones_lectura on public.comisiones
  for select to authenticated
  using (
    negocio_id = (select public.my_negocio_id_text())
    and (
      (select public.my_app_role()) in ('owner', 'admin')
      or profesional_id = (select auth.uid())
      or (select public.is_staff())
    )
  );

revoke insert, update, delete, truncate on public.comisiones from anon, authenticated;

-- La formula. Todo lo que ensene una comision sale de aqui.
create or replace function public.comision_de_fichas(p_fichas uuid[], p_desde timestamptz, p_hasta timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
declare
  v_negocio     text;
  v_pct_ficha   numeric;
  v_cfg         jsonb;
  v_pct         numeric;
  v_importe     text;
  v_addons      boolean;
  v_propinas    boolean;
  v_iva         numeric;
  v_ventas      bigint;
  v_propina     bigint;
  v_num         integer;
  v_suplementos bigint := 0;
  v_base        numeric;
begin
  select pr.negocio_id, pr.comision_pct into v_negocio, v_pct_ficha
    from public.profesionales pr
   where pr.id = any(p_fichas)
   order by pr.created_at
   limit 1;
  if v_negocio is null then return null; end if;

  select c.config into v_cfg from public.negocio_config c where c.negocio_id = v_negocio;
  v_cfg      := coalesce(v_cfg, '{}'::jsonb);
  v_pct      := coalesce(v_pct_ficha, (v_cfg->>'comisionBase')::numeric, 15);
  v_importe  := coalesce(v_cfg->>'comisionBaseImporte', 'neto');
  v_addons   := coalesce((v_cfg->>'comisionAddons')::boolean, true);
  v_propinas := coalesce((v_cfg->>'comisionPropinas')::boolean, false);

  select f.tipo_iva_defecto into v_iva from public.config_fiscal f where f.negocio_id = v_negocio;
  v_iva := coalesce(v_iva, 21);

  -- total_cents ya lleva restado el descuento y sumada la propina.
  select coalesce(sum(c.total_cents - c.propina_cents), 0), coalesce(sum(c.propina_cents), 0), count(*)
    into v_ventas, v_propina, v_num
    from public.cobros c
   where c.profesional_id = any(p_fichas)
     and c.negocio_id = v_negocio
     and c.estado = 'completado'
     and c.cobrado_at >= p_desde and c.cobrado_at < p_hasta;

  if not v_addons then
    select coalesce(sum(l.precio_cents * l.cantidad), 0) into v_suplementos
      from public.cobro_lineas l
      join public.cobros c on c.id = l.cobro_id
     where c.profesional_id = any(p_fichas)
       and c.negocio_id = v_negocio
       and c.estado = 'completado'
       and c.cobrado_at >= p_desde and c.cobrado_at < p_hasta
       and l.tipo = 'suplemento';
  end if;

  v_base := v_ventas - v_suplementos;
  if v_importe = 'neto' then
    v_base := v_base / (1 + v_iva / 100);
  end if;
  -- La propina no lleva IVA: se suma despues de quitarlo.
  if v_propinas then
    v_base := v_base + v_propina;
  end if;

  return jsonb_build_object(
    'base_cents', round(v_base)::bigint,
    'porcentaje_aplicado', v_pct,
    'comision_cents', round(v_base * v_pct / 100)::bigint,
    'comision_base', v_importe,
    'incluir_addons', v_addons,
    'incluir_propinas', v_propinas,
    'iva_pct', v_iva,
    'ventas_cents', v_ventas,
    'propinas_cents', v_propina,
    'suplementos_cents', v_suplementos,
    'num_cobros', v_num,
    'fichas', to_jsonb(p_fichas)
  );
end;
$fn$;

-- Vale el id de la ficha o el de la cuenta: las pantallas antiguas pasan la cuenta.
create or replace function public.ficha_o_cuenta(
  p_id uuid, out negocio_id text, out cuenta uuid, out fichas uuid[], out nombre text)
language sql
stable
security definer
set search_path to 'public'
as $fn$
  select pr.negocio_id, pr.profile_id, array[pr.id], pr.nombre
    from public.profesionales pr
   where pr.id = p_id
  union all
  select min(pr.negocio_id), p_id, array_agg(pr.id order by pr.created_at), min(pr.nombre)
    from public.profesionales pr
   where pr.profile_id = p_id
  having count(*) > 0
  limit 1;
$fn$;

create or replace function public.calcular_comisiones_periodo(
  p_profesional_id uuid, p_desde timestamptz, p_hasta timestamptz)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v record;
begin
  select * into v from public.ficha_o_cuenta(p_profesional_id);
  if v.negocio_id is null then
    return jsonb_build_object('ok', false, 'error', 'Profesional no encontrado');
  end if;
  perform public.exige_mi_negocio(v.negocio_id, v.cuenta is distinct from (select auth.uid()));

  return jsonb_build_object('ok', true, 'resultado',
    public.comision_de_fichas(v.fichas, p_desde, p_hasta)
    || jsonb_build_object(
         'profesional_id', p_profesional_id,
         'profesional_nombre', v.nombre,
         'periodo_inicio', p_desde,
         'periodo_fin', p_hasta));
end;
$fn$;

-- Guarda una liquidacion. Las dos RPC publicas son envoltorios de esta.
create or replace function public.liquidar_fichas(
  p_id uuid, p_desde timestamptz, p_hasta timestamptz, p_marcar_pagada boolean, p_recalcular boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v         record;
  v_previa  public.comisiones;
  v_calculo jsonb;
  v_id      uuid;
begin
  select * into v from public.ficha_o_cuenta(p_id);
  if v.negocio_id is null then
    return jsonb_build_object('ok', false, 'error', 'Profesional no encontrado');
  end if;
  perform public.exige_mi_negocio(v.negocio_id, true);

  if p_hasta <= p_desde then
    return jsonb_build_object('ok', false, 'error', 'El periodo termina antes de empezar.');
  end if;

  -- Dos pulsaciones a la vez no pueden liquidar dos veces.
  perform pg_advisory_xact_lock(hashtextextended('comisiones:' || v.fichas[1]::text, 0));

  select c.* into v_previa
    from public.comisiones c
   where c.ficha_id = any(v.fichas)
     and c.estado <> 'anulada'
     and tstzrange(c.periodo_inicio, c.periodo_fin, '[)') && tstzrange(p_desde, p_hasta, '[)')
   order by c.periodo_inicio
   limit 1;

  if v_previa.id is not null then
    if v_previa.estado = 'pagada' then
      return jsonb_build_object('ok', false, 'error', 'Ese periodo ya esta liquidado y pagado.');
    end if;
    if not p_recalcular then
      return jsonb_build_object('ok', false, 'error', 'Ya existe una liquidacion para este periodo');
    end if;
    if v_previa.periodo_inicio <> p_desde or v_previa.periodo_fin <> p_hasta then
      return jsonb_build_object('ok', false, 'error', 'Ya hay una liquidacion que pisa estas fechas.');
    end if;
  end if;

  v_calculo := public.comision_de_fichas(v.fichas, p_desde, p_hasta)
    || jsonb_build_object('profesional_nombre', v.nombre, 'periodo_inicio', p_desde, 'periodo_fin', p_hasta);

  if v_previa.id is not null then
    update public.comisiones c
       set base_calculo_cents     = (v_calculo->>'base_cents')::integer,
           porcentaje_aplicado    = (v_calculo->>'porcentaje_aplicado')::numeric,
           importe_comision_cents = (v_calculo->>'comision_cents')::integer,
           comision_base          = v_calculo->>'comision_base',
           incluir_addons         = (v_calculo->>'incluir_addons')::boolean,
           incluir_propinas       = (v_calculo->>'incluir_propinas')::boolean,
           estado                 = case when p_marcar_pagada then 'pagada' else 'pendiente' end,
           pagada_en              = case when p_marcar_pagada then now() end,
           detalles               = v_calculo
     where c.id = v_previa.id
    returning c.id into v_id;
  else
    insert into public.comisiones (
      negocio_id, ficha_id, profesional_id, periodo_inicio, periodo_fin,
      base_calculo_cents, porcentaje_aplicado, comision_base, incluir_addons, incluir_propinas,
      importe_comision_cents, estado, pagada_en, detalles
    ) values (
      v.negocio_id, v.fichas[1], v.cuenta, p_desde, p_hasta,
      (v_calculo->>'base_cents')::integer, (v_calculo->>'porcentaje_aplicado')::numeric,
      v_calculo->>'comision_base', (v_calculo->>'incluir_addons')::boolean,
      (v_calculo->>'incluir_propinas')::boolean, (v_calculo->>'comision_cents')::integer,
      case when p_marcar_pagada then 'pagada' else 'pendiente' end,
      case when p_marcar_pagada then now() end,
      v_calculo
    )
    returning id into v_id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'liquidacion_id', v_id,
    'comision_id', v_id,
    'importe', (v_calculo->>'comision_cents')::integer,
    'importe_comision_cents', (v_calculo->>'comision_cents')::integer,
    'base_calculo_cents', (v_calculo->>'base_cents')::integer,
    'porcentaje_aplicado', (v_calculo->>'porcentaje_aplicado')::numeric,
    'estado', case when p_marcar_pagada then 'pagada' else 'pendiente' end,
    'calculo', v_calculo
  );
end;
$fn$;

create or replace function public.generar_liquidacion(
  p_profesional_id uuid, p_periodo_inicio timestamptz, p_periodo_fin timestamptz)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $fn$
begin
  perform public.exige_mi_negocio((select f.negocio_id from public.ficha_o_cuenta(p_profesional_id) f), true);
  return public.liquidar_fichas(p_profesional_id, p_periodo_inicio, p_periodo_fin, false, false);
end;
$fn$;

create or replace function public.liquidar_comision_periodo(
  p_profesional_id uuid, p_periodo_inicio date, p_periodo_fin date, p_marcar_pagada boolean default false)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_negocio text := (select f.negocio_id from public.ficha_o_cuenta(p_profesional_id) f);
  v_zona    text;
begin
  perform public.exige_mi_negocio(v_negocio, true);
  v_zona := public.zona_negocio(v_negocio);
  return public.liquidar_fichas(
    p_profesional_id,
    p_periodo_inicio::timestamp at time zone v_zona,
    (p_periodo_fin + 1)::timestamp at time zone v_zona,
    p_marcar_pagada,
    true);
end;
$fn$;

create or replace function public.marcar_liquidacion_pagada(p_liquidacion_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_negocio_id    text;
  v_estado_actual text;
begin
  select negocio_id into v_negocio_id from public.profiles where id = auth.uid();
  if v_negocio_id is null then return jsonb_build_object('ok', false, 'error', 'Usuario no valido'); end if;
  perform public.exige_mi_negocio(v_negocio_id, true);

  select estado into v_estado_actual from public.comisiones
   where id = p_liquidacion_id and negocio_id = v_negocio_id;
  if v_estado_actual is null then return jsonb_build_object('ok', false, 'error', 'Liquidacion no encontrada'); end if;
  if v_estado_actual = 'pagada' then return jsonb_build_object('ok', false, 'error', 'Liquidacion ya esta pagada'); end if;
  if v_estado_actual = 'anulada' then return jsonb_build_object('ok', false, 'error', 'Esa liquidacion esta anulada'); end if;

  update public.comisiones set estado = 'pagada', pagada_en = now()
   where id = p_liquidacion_id and negocio_id = v_negocio_id;
  return jsonb_build_object('ok', true, 'liquidacion_id', p_liquidacion_id, 'pagada_en', now());
end;
$fn$;

create or replace function public.anular_liquidacion(p_liquidacion_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_negocio_id text;
begin
  select negocio_id into v_negocio_id from public.profiles where id = auth.uid();
  if v_negocio_id is null then return jsonb_build_object('ok', false, 'error', 'Usuario no valido'); end if;
  perform public.exige_mi_negocio(v_negocio_id, true);

  update public.comisiones set estado = 'anulada' where id = p_liquidacion_id and negocio_id = v_negocio_id;
  if not found then return jsonb_build_object('ok', false, 'error', 'Liquidacion no encontrada'); end if;
  return jsonb_build_object('ok', true, 'liquidacion_id', p_liquidacion_id);
end;
$fn$;

create or replace function public.obtener_liquidaciones(
  p_negocio_id text default null, p_profesional_id uuid default null, p_estado text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_negocio_id text;
  v_role       text;
  v_resultado  jsonb;
begin
  select negocio_id, role into v_negocio_id, v_role from public.profiles where id = auth.uid();
  if v_negocio_id is null then return jsonb_build_object('ok', false, 'error', 'Usuario no valido'); end if;
  if p_negocio_id is not null and p_negocio_id != v_negocio_id then
    return jsonb_build_object('ok', false, 'error', 'Negocio no coincide');
  end if;

  select jsonb_agg(jsonb_build_object(
           'id', c.id, 'profesional_id', c.profesional_id, 'ficha_id', c.ficha_id,
           'profesional_nombre', coalesce(pr.nombre, p.nombre, c.detalles->>'profesional_nombre'),
           'periodo_inicio', c.periodo_inicio, 'periodo_fin', c.periodo_fin,
           'base_calculo_cents', c.base_calculo_cents, 'porcentaje_aplicado', c.porcentaje_aplicado,
           'importe_comision_cents', c.importe_comision_cents, 'estado', c.estado,
           'created_at', c.created_at, 'pagada_en', c.pagada_en)
         order by c.periodo_fin desc, c.created_at desc)
    into v_resultado
    from public.comisiones c
    left join public.profesionales pr on pr.id = c.ficha_id
    left join public.profiles p on p.id = c.profesional_id
   where c.negocio_id = v_negocio_id
     and (p_profesional_id is null or c.profesional_id = p_profesional_id or c.ficha_id = p_profesional_id)
     and (p_estado is null or c.estado = p_estado)
     and (v_role in ('owner', 'admin') or c.profesional_id = auth.uid() or public.is_staff());

  return jsonb_build_object('ok', true, 'liquidaciones', coalesce(v_resultado, '[]'::jsonb));
end;
$fn$;

CREATE OR REPLACE FUNCTION "public"."mi_jornada_resumen"("p_desde" timestamp with time zone, "p_hasta" timestamp with time zone, "p_profesional_id" "uuid" DEFAULT NULL::"uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_uid uuid := auth.uid();
  v_negocio text; v_role text; v_nombre text;
  v_prof_id uuid; v_prof_pedido uuid; v_prof_nombre text; v_comision_pct numeric;
  v_config jsonb; v_is_manager boolean; v_show_money boolean; v_show_comision boolean;
  v_citas_completadas int := 0; v_tintes int := 0; v_horas numeric := 0;
  v_total_cents bigint := 0; v_propinas_cents bigint := 0; v_efectivo_cents bigint := 0;
  v_datafono_cents bigint := 0; v_cobros_count int := 0; v_ticket_medio_cents bigint := 0;
  v_comision_cents bigint := 0; v_citas_lista jsonb := '[]'::jsonb; v_result jsonb;
begin
  if v_uid is null then raise exception 'no_autenticado'; end if;

  select negocio_id, role, trim(coalesce(nombre,'') || ' ' || coalesce(apellido,''))
    into v_negocio, v_role, v_nombre
  from profiles where id = v_uid;
  if v_negocio is null then raise exception 'sin_perfil'; end if;

  -- Acceso compartido (un salon, un correo): la ficha no se puede deducir de
  -- la cuenta, porque la cuenta es la del jefe. La dice el cliente y aqui se
  -- comprueba que existe, que es de ESTE salon y que el salon esta en ese modo.
  if p_profesional_id is not null and exists (
    select 1 from salon_acceso sa where sa.negocio_id = v_negocio and sa.modo = 'compartido'
  ) then
    select pr.id into v_prof_pedido from profesionales pr
     where pr.id = p_profesional_id and pr.negocio_id = v_negocio;
  end if;

  select id, nombre, comision_pct
    into v_prof_id, v_prof_nombre, v_comision_pct
  from profesionales
  where negocio_id = v_negocio
    and ((v_prof_pedido is not null and id = v_prof_pedido) or (v_prof_pedido is null and profile_id = v_uid))
  limit 1;

  select config into v_config from negocio_config where negocio_id = v_negocio;
  v_config := coalesce(v_config, '{}'::jsonb);

  v_is_manager := v_role in ('owner','admin');
  v_show_money := v_is_manager or coalesce((v_config->>'mi_jornada_mostrar_importes')::boolean, true);
  v_show_comision := v_is_manager or coalesce((v_config->>'mi_jornada_mostrar_comision')::boolean, false);

  -- Horas efectivas: misma fuente de verdad que el registro de jornada legal.
  if v_prof_id is not null then
    select coalesce(sum(t.minutos) filter (where t.clase = 'trabajo'), 0) / 60.0
      into v_horas
    from public.jornada_tramos(
      v_negocio, p_desde, p_hasta, v_prof_id,
      coalesce(nullif(v_config->>'control_horario_zona', ''), public.zona_negocio(v_negocio))
    ) t;
  end if;

  if v_prof_id is not null then
    select
      count(*) filter (where c.estado = 'completada'),
      count(*) filter (where c.estado = 'completada' and (
        s.categoria ilike '%color%' or coalesce(s.duracion_espera_min, 0) > 0
        or c.formula_producto is not null or c.formula_tono is not null))
    into v_citas_completadas, v_tintes
    from citas c
    left join servicios s on s.id = c.servicio_id
    where c.profesional_id = v_prof_id and c.negocio_id = v_negocio
      and c.inicio >= p_desde and c.inicio < p_hasta;

    if v_show_money then
      select coalesce(sum(total_cents), 0), coalesce(sum(propina_cents), 0),
             coalesce(sum(efectivo_cents), 0), coalesce(sum(datafono_cents), 0), count(*)
      into v_total_cents, v_propinas_cents, v_efectivo_cents, v_datafono_cents, v_cobros_count
      from cobros
      where profesional_id = v_prof_id and negocio_id = v_negocio and estado = 'completado'
        and cobrado_at >= p_desde and cobrado_at < p_hasta;

      if v_cobros_count > 0 then v_ticket_medio_cents := v_total_cents / v_cobros_count; end if;
      if v_show_comision then
        v_comision_cents := (public.comision_de_fichas(array[v_prof_id], p_desde, p_hasta)->>'comision_cents')::bigint;
      end if;
    end if;

    select coalesce(jsonb_agg(to_jsonb(sub) order by sub.inicio desc), '[]'::jsonb)
      into v_citas_lista
    from (
      select c.inicio as inicio, cl.nombre as cliente, s.nombre as servicio,
        (s.categoria ilike '%color%' or coalesce(s.duracion_espera_min, 0) > 0
          or c.formula_producto is not null or c.formula_tono is not null) as es_tinte
      from citas c
      left join servicios s on s.id = c.servicio_id
      left join clientes cl on cl.id = c.cliente_id
      where c.profesional_id = v_prof_id and c.negocio_id = v_negocio
        and c.estado = 'completada' and c.inicio >= p_desde and c.inicio < p_hasta
      limit 100
    ) sub;
  end if;

  v_result := jsonb_build_object(
    'profesional', jsonb_build_object(
      'id', v_prof_id,
      'nombre', coalesce(nullif(v_prof_nombre, ''), nullif(v_nombre, ''), 'Tu jornada'),
      'vinculado', v_prof_id is not null),
    'rol', v_role,
    'horas', round(v_horas, 2),
    'citas_completadas', v_citas_completadas,
    'tintes', v_tintes,
    'citas_lista', v_citas_lista,
    'puede_ver_importes', v_show_money,
    'puede_ver_comision', v_show_comision);

  if v_show_money then
    v_result := v_result || jsonb_build_object(
      'total_cents', v_total_cents, 'propinas_cents', v_propinas_cents,
      'efectivo_cents', v_efectivo_cents, 'datafono_cents', v_datafono_cents,
      'cobros_count', v_cobros_count, 'ticket_medio_cents', v_ticket_medio_cents);
  end if;
  if v_show_comision then
    v_result := v_result || jsonb_build_object('comision_cents', v_comision_cents);
  end if;

  return v_result;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."equipo_jornada_ranking"("p_desde" timestamp with time zone, "p_hasta" timestamp with time zone) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_uid uuid := auth.uid();
  v_negocio text; v_role text; v_zona text; v_prof record;
  v_result jsonb := '[]'::jsonb; v_item jsonb;
  v_horas numeric; v_citas_completadas int; v_ingresos_cents bigint;
  v_propinas_cents bigint; v_cobros_count int; v_comision_cents bigint;
  v_servicios jsonb; v_reposo_total numeric; v_reposo_usado numeric;
begin
  if v_uid is null then raise exception 'no_autenticado'; end if;
  select negocio_id, role into v_negocio, v_role from profiles where id = v_uid;
  if v_negocio is null then raise exception 'sin_perfil'; end if;
  if v_role not in ('owner','admin') then raise exception 'solo_gestor'; end if;

  select nullif(c.config->>'control_horario_zona', '') into v_zona
    from negocio_config c where c.negocio_id = v_negocio;
  v_zona := coalesce(v_zona, public.zona_negocio(v_negocio));

  for v_prof in
    select p.id, p.nombre, p.profile_id, p.comision_pct
    from profesionales p
    where p.negocio_id = v_negocio and p.activo = true
    order by p.nombre
  loop
    select coalesce(sum(t.minutos) filter (where t.clase = 'trabajo'), 0) / 60.0
      into v_horas
    from public.jornada_tramos(v_negocio, p_desde, p_hasta, v_prof.id, v_zona) t;

    select count(*) into v_citas_completadas
    from citas c where c.profesional_id = v_prof.id and c.negocio_id = v_negocio
      and c.estado = 'completada' and c.inicio >= p_desde and c.inicio < p_hasta;

    select coalesce(jsonb_agg(jsonb_build_object('nombre', nombre, 'count', cnt) order by cnt desc), '[]'::jsonb)
      into v_servicios
    from (
      select coalesce(s.nombre, 'Sin servicio') as nombre, count(*) as cnt
      from citas c left join servicios s on s.id = c.servicio_id
      where c.profesional_id = v_prof.id and c.negocio_id = v_negocio
        and c.estado = 'completada' and c.inicio >= p_desde and c.inicio < p_hasta
      group by coalesce(s.nombre, 'Sin servicio')
      order by count(*) desc
      limit 5
    ) sub;

    select coalesce(sum(total_cents),0), coalesce(sum(propina_cents),0), count(*)
      into v_ingresos_cents, v_propinas_cents, v_cobros_count
    from cobros where profesional_id = v_prof.id and negocio_id = v_negocio
      and estado = 'completado' and cobrado_at >= p_desde and cobrado_at < p_hasta;

    v_comision_cents := (public.comision_de_fichas(array[v_prof.id], p_desde, p_hasta)->>'comision_cents')::bigint;

    -- Tiempo de reposo (tinte/mechas): total disponible vs aprovechado atendiendo a otro cliente.
    -- Excluye reposos "anidados" (una cita que arranca dentro del reposo de otra propia), igual
    -- que el calculo ya existente en Informes (reposoData), para no contar el mismo hueco dos veces.
    select coalesce(sum(totalmin),0), coalesce(sum(usedmin),0) into v_reposo_total, v_reposo_usado
    from (
      select
        extract(epoch from (c.fin_espera - c.fin_activa))/60.0 as totalmin,
        (
          select coalesce(sum(greatest(0, extract(epoch from (least(d.fin, c.fin_espera) - greatest(d.inicio, c.fin_activa)))/60.0)), 0)
          from citas d
          where d.profesional_id = v_prof.id and d.id <> c.id
            and d.estado in ('pendiente', 'confirmada', 'completada')
            and d.inicio < c.fin_espera and d.fin > c.fin_activa
        ) as usedmin
      from citas c
      where c.profesional_id = v_prof.id and c.negocio_id = v_negocio
        and c.estado = 'completada'
        and c.fin_activa is not null and c.fin_espera is not null
        and c.fin_espera > c.fin_activa
        and c.inicio >= p_desde and c.inicio < p_hasta
        and not exists (
          select 1 from citas host
          where host.profesional_id = v_prof.id and host.id <> c.id
            and host.fin_activa is not null and host.fin_espera is not null
            and c.inicio >= host.fin_activa and c.inicio < host.fin_espera
        )
    ) sub;

    v_item := jsonb_build_object(
      'id', v_prof.id, 'nombre', v_prof.nombre,
      'horas', round(v_horas, 2),
      'citas_completadas', v_citas_completadas,
      'servicios_top', v_servicios,
      'reposo_total_min', round(coalesce(v_reposo_total,0)::numeric, 1),
      'reposo_usado_min', round(least(coalesce(v_reposo_usado,0), coalesce(v_reposo_total,0))::numeric, 1),
      'ingresos_cents', v_ingresos_cents,
      'propinas_cents', v_propinas_cents,
      'cobros_count', v_cobros_count,
      'comision_cents', v_comision_cents
    );
    v_result := v_result || jsonb_build_array(v_item);
  end loop;

  return jsonb_build_object('ok', true, 'profesionales', v_result);
end;
$$;

-- Internas: solo las llaman las funciones de arriba.
revoke all on function public.comision_de_fichas(uuid[], timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.ficha_o_cuenta(uuid) from public, anon, authenticated;
revoke all on function public.liquidar_fichas(uuid, timestamptz, timestamptz, boolean, boolean) from public, anon, authenticated;

notify pgrst, 'reload schema';
