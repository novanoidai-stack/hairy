-- La venta entera en el cobro, cada forma de pago en su columna, y los gastos en el arqueo.
--
-- Nada de esto ha llegado a pasar: en produccion no hay senales pagadas ni Bizum. Pasaria en cuanto
-- Stripe este activo.
--
--   * La senal se restaba de cobros.total_cents, y la senal no crea cobro. Un servicio de 45 EUR con
--     15 de senal quedaba en 30: 15 EUR fuera de ingresos, del ticket y de la comision. Ahora
--     total_cents es la venta y efectivo + datafono + online + bizum suman ese total.
--   * Con Bizum, online o mixto el dinero no caia en ninguna columna, y en consumir_bono_cita caia en
--     efectivo: el arqueo no cuadraba.
--   * registrar_cobro_online convertia el datafono de Terminal en 'online'.
--
-- Esto si pasa hoy: un gasto pagado de la caja no se restaba, asi que el arqueo daba descuadre por
-- comprar cafe. cerrar_caja resta los gastos en efectivo anotados durante la sesion.

alter table public.sesiones_caja add column if not exists teorico_gastos_cents integer;

-- Lo que ha salido de la caja desde que se abrio.
create or replace function public.gastos_efectivo_de_sesion(p_negocio_id text, p_desde timestamptz)
returns integer
language sql
stable
security definer
set search_path to 'public'
as $fn$
  select coalesce(sum(g.importe_cents), 0)::integer
    from public.gastos g
   where g.negocio_id = p_negocio_id
     and g.metodo_pago = 'efectivo'
     and g.created_at >= p_desde;
$fn$;

CREATE OR REPLACE FUNCTION "public"."crear_cobro_desde_cita"("p_cita_id" "uuid", "p_metodo" "text", "p_propina_cents" integer DEFAULT 0, "p_descuento_cents" integer DEFAULT 0, "p_efectivo_cents" integer DEFAULT NULL::integer, "p_datafono_cents" integer DEFAULT NULL::integer, "p_lineas_extra" "jsonb" DEFAULT '[]'::"jsonb", "p_base_cents" integer DEFAULT NULL::integer) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_caller_negocio text;
  v_cita public.citas%rowtype;
  v_precio numeric;
  v_nombre text;
  v_base_cents integer;
  v_addon record;
  v_addons_cents integer;
  v_senal_cents integer;
  v_pendiente integer;
  v_onl integer;
  v_biz integer;
  v_extras_cents integer;
  v_total_cents integer;
  v_prop integer := greatest(0, coalesce(p_propina_cents, 0));
  v_desc integer := greatest(0, coalesce(p_descuento_cents, 0));
  v_efe integer;
  v_dat integer;
  v_cobro_id uuid;
  v_extra_line jsonb;
  v_extra_tipo text;
  v_extra_ref uuid;
begin
  select negocio_id into v_caller_negocio from public.profiles where id = auth.uid();
  if v_caller_negocio is null then raise exception 'sin_perfil'; end if;

  select * into v_cita from public.citas where id = p_cita_id;
  if not found then raise exception 'cita_no_encontrada'; end if;
  if v_cita.negocio_id <> v_caller_negocio then raise exception 'no_autorizado'; end if;
  if v_cita.cobrada then raise exception 'cita_ya_cobrada'; end if;
  if p_metodo not in ('efectivo','datafono','online','bizum','mixto') then raise exception 'metodo_invalido'; end if;

  select precio, nombre into v_precio, v_nombre from public.servicios where id = v_cita.servicio_id;
  -- Importe del servicio: el editado en el POS si llega, si no el de catalogo.
  if p_base_cents is not null then
    if p_base_cents < 0 then raise exception 'base_invalida'; end if;
    v_base_cents := p_base_cents;
  else
    v_base_cents := coalesce(round(coalesce(v_precio, 0) * 100), 0);
  end if;

  select coalesce(sum(importe_cents), 0) into v_senal_cents
  from public.pagos
  where cita_id = p_cita_id and tipo = 'senal' and estado in ('completado','pagado','succeeded','paid');

  if p_lineas_extra is null then
    p_lineas_extra := '[]'::jsonb;
  end if;

  if jsonb_typeof(p_lineas_extra) = 'array' then
    SELECT coalesce(sum((e->>'precio_cents')::int * (e->>'cantidad')::int), 0)
    INTO v_extras_cents
    FROM jsonb_array_elements(p_lineas_extra) as e;
  else
    v_extras_cents := 0;
  end if;

  -- Add-ons de la cita: solo dinero desde 2026-09-01, pero dinero que hay que
  -- cobrar. Se suman al total y dejan linea propia para informes/comisiones.
  select coalesce(sum(round(coalesce(sa.precio, 0) * 100)), 0)
    into v_addons_cents
    from public.cita_addons ca
    join public.service_addons sa on sa.id = ca.addon_id
   where ca.cita_id = p_cita_id;

  -- total_cents es la venta entera. La senal ya pagada es parte de ese total y solo se cobra el resto.
  v_total_cents := greatest(0, v_base_cents + v_addons_cents + v_extras_cents - v_desc) + v_prop;
  v_senal_cents := least(coalesce(v_senal_cents, 0), v_total_cents);
  v_pendiente := v_total_cents - v_senal_cents;

  if p_metodo = 'mixto' then
    v_efe := greatest(0, coalesce(p_efectivo_cents, 0));
    v_dat := greatest(0, coalesce(p_datafono_cents, 0));
    if v_efe + v_dat <> v_pendiente then raise exception 'split_no_cuadra'; end if;
  else
    v_efe := case when p_metodo = 'efectivo' then v_pendiente else 0 end;
    v_dat := case when p_metodo = 'datafono' then v_pendiente else 0 end;
  end if;
  v_onl := v_senal_cents + case when p_metodo = 'online' then v_pendiente else 0 end;
  v_biz := case when p_metodo = 'bizum' then v_pendiente else 0 end;

  insert into public.cobros (
    negocio_id, cita_id, grupo_id, profesional_id, cliente_id,
    total_cents, propina_cents, descuento_cents, metodo,
    efectivo_cents, datafono_cents, online_cents, bizum_cents, origen, estado
  ) values (
    v_cita.negocio_id, v_cita.id, v_cita.grupo_id, v_cita.profesional_id, v_cita.cliente_id,
    v_total_cents, v_prop, v_desc, p_metodo,
    v_efe, v_dat, v_onl, v_biz, 'pos', 'completado'
  ) returning id into v_cobro_id;

  insert into public.cobro_lineas (cobro_id, tipo, ref_id, nombre, precio_cents, cantidad)
  values (v_cobro_id, 'servicio', v_cita.servicio_id, coalesce(v_nombre, 'Servicio'), v_base_cents, 1);

  for v_addon in
    select ca.addon_id, sa.nombre, round(coalesce(sa.precio, 0) * 100) as precio_cents
      from public.cita_addons ca
      join public.service_addons sa on sa.id = ca.addon_id
     where ca.cita_id = p_cita_id
  loop
    -- 'suplemento', no 'addon': 'addon' no esta en cobro_lineas_tipo_check y era
    -- un 23514 seguro (cobrar una cita con extras fallaba desde el 1 sep 2026).
    insert into public.cobro_lineas (cobro_id, tipo, ref_id, nombre, precio_cents, cantidad)
    values (v_cobro_id, 'suplemento', v_addon.addon_id, v_addon.nombre, v_addon.precio_cents, 1);
  end loop;

  if jsonb_typeof(p_lineas_extra) = 'array' and jsonb_array_length(p_lineas_extra) > 0 then
    for v_extra_line in select * from jsonb_array_elements(p_lineas_extra) loop
      v_extra_tipo := coalesce(nullif(trim(coalesce(v_extra_line->>'tipo', '')), ''), 'producto');
      if v_extra_tipo not in ('servicio','producto','suplemento','bono') then raise exception 'linea_tipo_invalido'; end if;
      v_extra_ref := (case when nullif(trim(coalesce(v_extra_line->>'ref_id', '')), '') is null
                           then null else (v_extra_line->>'ref_id')::uuid end);
      perform public.cobro_linea_ref_valida(v_caller_negocio, v_extra_tipo, v_extra_ref);

      insert into public.cobro_lineas (cobro_id, tipo, ref_id, nombre, precio_cents, cantidad)
      values (
        v_cobro_id,
        v_extra_tipo,
        v_extra_ref,
        coalesce(v_extra_line->>'nombre', 'Extra'),
        (v_extra_line->>'precio_cents')::int,
        coalesce((v_extra_line->>'cantidad')::int, 1)
      );
    end loop;
  end if;

  -- 2F: enlace de trazabilidad producto-usado <-> producto-cobrado (mejor esfuerzo;
  -- asigna una columna nullable, no puede romper el cobro).
  update public.cita_productos cp
  set cobro_linea_id = cl.id
  from public.cobro_lineas cl
  where cl.cobro_id = v_cobro_id
    and cl.tipo = 'producto'
    and cl.ref_id is not null
    and cp.cita_id = v_cita.id
    and cp.producto_id = cl.ref_id
    and cp.cobro_linea_id is null;

  update public.citas set cobrada = true, cobro_id = v_cobro_id where id = v_cita.id;

  return v_cobro_id;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."registrar_cobro_online"("p_pago_id" "uuid", "p_metodo" "text" DEFAULT 'online'::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_pago public.pagos;
  v_cab public.citas;
  v_prop int; v_desc int; v_metodo text;
  v_base_total int; v_n int; v_i int := 0;
  v_acc_total int := 0; v_acc_prop int := 0;
  v_share int; v_pshare int;
  v_first uuid := null; v_cobro uuid;
  v_precio numeric; v_nombre text; v_base int;
  v_senal int; v_venta int;
  r record;
begin
  select * into v_pago from public.pagos where id = p_pago_id;
  if not found then raise exception 'pago_no_encontrado'; end if;
  if v_pago.cita_id is null then return null; end if;

  select * into v_cab from public.citas where id = v_pago.cita_id;
  if not found then return null; end if;

  v_prop := greatest(0, coalesce((v_pago.metadata->>'propina_cents')::int, 0));
  v_desc := greatest(0, coalesce((v_pago.metadata->>'descuento_cents')::int, 0));
  v_metodo := coalesce(nullif(p_metodo, ''), v_pago.metadata->>'metodo', 'online');
  if v_metodo not in ('online','bizum','datafono') then v_metodo := 'online'; end if;

  -- La senal ya pagada es parte de la venta: el pago de ahora solo cubre el resto.
  select coalesce(sum(p.importe_cents), 0) into v_senal
    from public.pagos p
   where p.cita_id = v_pago.cita_id and p.tipo = 'senal'
     and p.estado in ('completado','pagado','succeeded','paid');
  v_venta := v_pago.importe_cents + v_senal;

  if v_cab.grupo_id is null then
    if v_cab.cobrada then return v_cab.cobro_id; end if;
    select precio, nombre into v_precio, v_nombre from public.servicios where id = v_cab.servicio_id;
    v_base := coalesce(round(coalesce(v_precio,0)*100)::int, 0);
    insert into public.cobros (negocio_id, cita_id, grupo_id, profesional_id, cliente_id,
      total_cents, propina_cents, descuento_cents, metodo, efectivo_cents, datafono_cents, online_cents, origen, estado, idempotency_key)
    values (v_cab.negocio_id, v_cab.id, v_cab.grupo_id, v_cab.profesional_id, v_cab.cliente_id,
      v_venta, v_prop, v_desc, v_metodo, 0,
      case when v_metodo = 'datafono' then v_pago.importe_cents else 0 end,
      case when v_metodo = 'datafono' then v_senal else v_venta end,
      'portal', 'completado', 'pago:'||v_pago.id::text)
    returning id into v_cobro;
    insert into public.cobro_lineas (cobro_id, tipo, ref_id, nombre, precio_cents, cantidad)
    values (v_cobro, 'servicio', v_cab.servicio_id, coalesce(v_nombre,'Servicio'), v_base, 1);
    update public.citas set cobrada=true, cobro_id=v_cobro where id=v_cab.id and cobrada=false;
    return v_cobro;
  end if;

  -- GRUPO
  select coalesce(sum(round(coalesce(s.precio,0)*100)::int),0), count(*)
    into v_base_total, v_n
    from public.citas c left join public.servicios s on s.id=c.servicio_id
    where c.grupo_id = v_cab.grupo_id;

  for r in
    select c.id, c.profesional_id, c.cliente_id, c.negocio_id, c.servicio_id, c.cobrada,
           coalesce(round(coalesce(s.precio,0)*100)::int,0) as base, s.nombre
    from public.citas c left join public.servicios s on s.id=c.servicio_id
    where c.grupo_id = v_cab.grupo_id
    order by c.orden_en_grupo nulls first, c.inicio
  loop
    v_i := v_i + 1;
    if v_i < v_n then
      v_share  := case when v_base_total>0 then floor(v_venta::numeric * r.base / v_base_total)::int else 0 end;
      v_pshare := case when v_base_total>0 then floor(v_prop::numeric * r.base / v_base_total)::int else 0 end;
    else
      v_share  := v_venta - v_acc_total;
      v_pshare := v_prop - v_acc_prop;
    end if;
    v_acc_total := v_acc_total + v_share;
    v_acc_prop  := v_acc_prop + v_pshare;

    if r.cobrada then continue; end if;

    insert into public.cobros (negocio_id, cita_id, grupo_id, profesional_id, cliente_id,
      total_cents, propina_cents, descuento_cents, metodo, efectivo_cents, datafono_cents, online_cents, origen, estado, idempotency_key)
    values (r.negocio_id, r.id, v_cab.grupo_id, r.profesional_id, r.cliente_id,
      greatest(0, v_share), greatest(0, v_pshare), 0, v_metodo, 0,
      case when v_metodo = 'datafono' then greatest(0, v_share) else 0 end,
      case when v_metodo = 'datafono' then 0 else greatest(0, v_share) end,
      'portal', 'completado',
      'pago:'||v_pago.id::text||':'||r.id::text)
    returning id into v_cobro;
    insert into public.cobro_lineas (cobro_id, tipo, ref_id, nombre, precio_cents, cantidad)
    values (v_cobro, 'servicio', r.servicio_id, coalesce(r.nombre,'Servicio'), r.base, 1);
    update public.citas set cobrada=true, cobro_id=v_cobro where id=r.id and cobrada=false;
    if v_first is null then v_first := v_cobro; end if;
  end loop;

  return v_first;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."crear_cobro_walkin"("p_lineas" "jsonb", "p_metodo" "text", "p_propina_cents" integer DEFAULT 0, "p_descuento_cents" integer DEFAULT 0, "p_profesional_id" "uuid" DEFAULT NULL::"uuid", "p_cliente_id" "uuid" DEFAULT NULL::"uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_negocio text;
  v_prop integer := greatest(0, coalesce(p_propina_cents, 0));
  v_desc integer := greatest(0, coalesce(p_descuento_cents, 0));
  v_base_cents integer := 0;
  v_total_cents integer;
  v_cobro_id uuid;
  v_linea jsonb;
  v_nombre text;
  v_precio integer;
  v_cantidad integer;
  v_ref_id uuid;
  v_tipo text;
begin
  select negocio_id into v_negocio from public.profiles where id = auth.uid();
  if v_negocio is null then raise exception 'sin_perfil'; end if;

  if p_metodo not in ('efectivo','datafono','online','bizum','mixto') then raise exception 'metodo_invalido'; end if;
  if p_lineas is null or jsonb_array_length(p_lineas) = 0 then raise exception 'sin_lineas'; end if;

  if p_profesional_id is not null
     and not exists (select 1 from public.profesionales where id = p_profesional_id and negocio_id = v_negocio) then
    raise exception 'profesional_no_autorizado';
  end if;

  if p_cliente_id is not null
     and not exists (select 1 from public.clientes where id = p_cliente_id and negocio_id = v_negocio) then
    raise exception 'cliente_no_autorizado';
  end if;

  -- Validar y totalizar las lineas antes de insertar nada.
  for v_linea in select * from jsonb_array_elements(p_lineas) loop
    v_nombre := trim(coalesce(v_linea->>'nombre', ''));
    v_precio := coalesce((v_linea->>'precio_cents')::integer, -1);
    v_cantidad := coalesce((v_linea->>'cantidad')::integer, 1);
    v_ref_id := nullif(trim(coalesce(v_linea->>'ref_id', '')), '')::uuid;
    -- Compatible hacia atras: sin 'tipo' se deduce como se deducia antes.
    v_tipo := coalesce(
      nullif(trim(coalesce(v_linea->>'tipo', '')), ''),
      case when v_ref_id is not null then 'producto' else 'servicio' end
    );
    if v_nombre = '' then raise exception 'linea_sin_nombre'; end if;
    if v_precio < 0 then raise exception 'linea_precio_invalido'; end if;
    if v_cantidad < 1 then raise exception 'linea_cantidad_invalida'; end if;
    -- Mismo juego de valores que cobro_lineas_tipo_check: mejor un error con
    -- nombre aqui que un 23514 opaco al insertar.
    if v_tipo not in ('servicio','producto','suplemento','bono') then raise exception 'linea_tipo_invalido'; end if;
    perform public.cobro_linea_ref_valida(v_negocio, v_tipo, v_ref_id);
    v_base_cents := v_base_cents + (v_precio * v_cantidad);
  end loop;

  v_total_cents := greatest(0, v_base_cents - v_desc) + v_prop;
  if v_total_cents <= 0 then raise exception 'total_invalido'; end if;

  insert into public.cobros (
    negocio_id, cita_id, profesional_id, cliente_id,
    total_cents, propina_cents, descuento_cents, metodo,
    efectivo_cents, datafono_cents, online_cents, bizum_cents, origen, estado
  ) values (
    v_negocio, null, p_profesional_id, p_cliente_id,
    v_total_cents, v_prop, v_desc, p_metodo,
    case when p_metodo = 'efectivo' then v_total_cents else 0 end,
    case when p_metodo = 'datafono' then v_total_cents else 0 end,
    case when p_metodo = 'online' then v_total_cents else 0 end,
    case when p_metodo = 'bizum' then v_total_cents else 0 end,
    'pos', 'completado'
  ) returning id into v_cobro_id;

  for v_linea in select * from jsonb_array_elements(p_lineas) loop
    v_ref_id := nullif(trim(coalesce(v_linea->>'ref_id', '')), '')::uuid;
    v_tipo := coalesce(
      nullif(trim(coalesce(v_linea->>'tipo', '')), ''),
      case when v_ref_id is not null then 'producto' else 'servicio' end
    );

    insert into public.cobro_lineas (cobro_id, tipo, ref_id, nombre, precio_cents, cantidad)
    values (
      v_cobro_id,
      v_tipo,
      v_ref_id,
      trim(v_linea->>'nombre'),
      (v_linea->>'precio_cents')::integer,
      coalesce((v_linea->>'cantidad')::integer, 1)
    );

    -- Stock: SOLO productos. Antes bastaba con traer ref_id, y por eso un
    -- servicio reventaba el FK de movimientos_inventario.producto_id.
    if v_tipo = 'producto' and v_ref_id is not null then
      update public.inventario
         set unidades = greatest(0, unidades - coalesce((v_linea->>'cantidad')::integer, 1)),
             ultima_modificacion = now(),
             modificado_por = auth.uid()
       where negocio_id = v_negocio
         and producto_id = v_ref_id;

      insert into public.movimientos_inventario (
        negocio_id, producto_id, tipo, unidades, motivo, creado_por, referencia_id, referencia_tipo, notas
      ) values (
        v_negocio, v_ref_id, 'salida',
        -coalesce((v_linea->>'cantidad')::integer, 1),
        'venta', auth.uid(), v_cobro_id, 'cobro', 'Venta en POS / Caja'
      );
    end if;
  end loop;

  return v_cobro_id;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."crear_cobro_desde_presupuesto"("p_presupuesto_id" "uuid", "p_metodo" "text" DEFAULT 'efectivo'::"text", "p_propina_cents" integer DEFAULT 0, "p_descuento_cents" integer DEFAULT 0) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_negocio text;
  v_pre public.presupuestos%rowtype;
  v_prop integer := greatest(0, coalesce(p_propina_cents, 0));
  v_desc integer := greatest(0, coalesce(p_descuento_cents, 0));
  v_base integer := 0;
  v_total integer;
  v_cobro_id uuid;
begin
  select negocio_id into v_negocio from public.profiles where id = auth.uid();
  if v_negocio is null then raise exception 'sin_perfil'; end if;
  if p_metodo not in ('efectivo','datafono','online','bizum','mixto') then raise exception 'metodo_invalido'; end if;

  select * into v_pre from public.presupuestos where id = p_presupuesto_id;
  if not found then raise exception 'presupuesto_no_encontrado'; end if;
  if v_pre.negocio_id <> v_negocio then raise exception 'no_autorizado'; end if;
  if v_pre.estado = 'cobrado' or v_pre.cobro_id is not null then raise exception 'presupuesto_ya_cobrado'; end if;

  select coalesce(sum(precio_cents * cantidad), 0) into v_base
  from public.presupuesto_lineas where presupuesto_id = p_presupuesto_id;
  if v_base <= 0 then raise exception 'presupuesto_sin_lineas'; end if;

  v_total := greatest(0, v_base - v_desc) + v_prop;
  if v_total <= 0 then raise exception 'total_invalido'; end if;

  insert into public.cobros (
    negocio_id, cita_id, profesional_id, cliente_id,
    total_cents, propina_cents, descuento_cents, metodo,
    efectivo_cents, datafono_cents, online_cents, bizum_cents, origen, estado, nota
  ) values (
    v_negocio, null, v_pre.profesional_id, v_pre.cliente_id,
    v_total, v_prop, v_desc, p_metodo,
    case when p_metodo = 'efectivo' then v_total else 0 end,
    case when p_metodo = 'datafono' then v_total else 0 end,
    case when p_metodo = 'online' then v_total else 0 end,
    case when p_metodo = 'bizum' then v_total else 0 end,
    'pos', 'completado',
    'Presupuesto P-' || coalesce(v_pre.numero::text, '?')
  ) returning id into v_cobro_id;

  insert into public.cobro_lineas (cobro_id, tipo, ref_id, nombre, precio_cents, cantidad)
  select v_cobro_id, 'servicio', null, nombre, precio_cents, cantidad
  from public.presupuesto_lineas where presupuesto_id = p_presupuesto_id
  order by orden, created_at;

  update public.presupuestos
    set estado = 'cobrado', cobro_id = v_cobro_id, modificado_at = now()
  where id = p_presupuesto_id;

  if v_pre.cita_id is not null then
    update public.citas set cobrada = true, cobro_id = v_cobro_id
    where id = v_pre.cita_id and coalesce(cobrada, false) = false;
  end if;

  return v_cobro_id;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."consumir_bono_cita"("p_cita_id" "uuid", "p_bono_id" "uuid", "p_propina_cents" integer DEFAULT 0, "p_lineas_extra" "jsonb" DEFAULT '[]'::"jsonb", "p_descuento_cents" integer DEFAULT 0, "p_metodo" "text" DEFAULT 'efectivo'::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_caller_negocio text;
  v_cita public.citas%rowtype;
  v_bono public.bonos%rowtype;
  v_cobro_id uuid;
  v_nombre text;
  v_prop integer := greatest(0, coalesce(p_propina_cents, 0));
  v_desc integer := greatest(0, coalesce(p_descuento_cents, 0));
  v_metodo text := coalesce(nullif(p_metodo, ''), 'efectivo');
  v_lineas jsonb := coalesce(p_lineas_extra, '[]'::jsonb);
  v_producto_cents integer := 0;
  v_addon record;
  v_addons_cents integer := 0;
  li jsonb;
  v_nombre_li text;
  v_precio_li integer;
  v_cant_li integer;
  v_ref_li uuid;
  v_tipo_li text;
  v_total integer;
  v_efectivo integer := 0;
  v_datafono integer := 0;
  v_online integer := 0;
  v_bizum integer := 0;
begin
  if v_metodo not in ('efectivo','datafono','online','bizum','mixto') then
    v_metodo := 'efectivo';
  end if;

  select negocio_id into v_caller_negocio from public.profiles where id = auth.uid();
  if v_caller_negocio is null then raise exception 'sin_perfil'; end if;

  select * into v_cita from public.citas where id = p_cita_id;
  if not found then raise exception 'cita_no_encontrada'; end if;
  if v_cita.negocio_id <> v_caller_negocio then raise exception 'no_autorizado'; end if;
  if v_cita.cobrada then raise exception 'cita_ya_cobrada'; end if;

  select * into v_bono from public.bonos where id = p_bono_id for update;
  if not found then raise exception 'bono_no_encontrado'; end if;
  if v_bono.negocio_id <> v_caller_negocio then raise exception 'no_autorizado'; end if;
  if v_bono.cliente_id <> v_cita.cliente_id then raise exception 'bono_cliente_distinto'; end if;
  if v_bono.servicio_id <> v_cita.servicio_id then raise exception 'bono_servicio_distinto'; end if;
  if v_bono.estado <> 'activo' or v_bono.sesiones_disponibles <= 0 then raise exception 'bono_agotado'; end if;

  for li in select * from jsonb_array_elements(v_lineas) loop
    v_precio_li := greatest(0, coalesce((li->>'precio_cents')::int, 0));
    v_cant_li := greatest(1, coalesce((li->>'cantidad')::int, 1));
    v_producto_cents := v_producto_cents + v_precio_li * v_cant_li;
  end loop;

  -- Add-ons de la cita: el bono NO los cubre, se cobran.
  select coalesce(sum(round(coalesce(sa.precio, 0) * 100)), 0)
    into v_addons_cents
    from public.cita_addons ca
    join public.service_addons sa on sa.id = ca.addon_id
   where ca.cita_id = p_cita_id;

  update public.bonos
  set sesiones_disponibles = sesiones_disponibles - 1,
      estado = case when sesiones_disponibles - 1 = 0 then 'agotado' else estado end,
      updated_at = now()
  where id = p_bono_id;

  select nombre into v_nombre from public.servicios where id = v_cita.servicio_id;

  v_total := greatest(0, v_producto_cents + v_addons_cents - v_desc) + v_prop;
  if v_metodo = 'datafono' then
    v_datafono := v_total;
  elsif v_metodo = 'online' then
    v_online := v_total;
  elsif v_metodo = 'bizum' then
    v_bizum := v_total;
  else
    if v_metodo = 'mixto' then v_metodo := 'efectivo'; end if;
    v_efectivo := v_total;
  end if;

  insert into public.cobros (
    negocio_id, cita_id, grupo_id, profesional_id, cliente_id,
    total_cents, propina_cents, descuento_cents, metodo,
    efectivo_cents, datafono_cents, online_cents, bizum_cents, origen, estado
  ) values (
    v_cita.negocio_id, v_cita.id, v_cita.grupo_id, v_cita.profesional_id, v_cita.cliente_id,
    v_total, v_prop, least(v_desc, v_producto_cents + v_addons_cents), v_metodo,
    v_efectivo, v_datafono, v_online, v_bizum, 'pos', 'completado'
  ) returning id into v_cobro_id;

  insert into public.cobro_lineas (cobro_id, tipo, ref_id, nombre, precio_cents, cantidad)
  values (v_cobro_id, 'servicio', v_cita.servicio_id, coalesce(v_nombre, 'Servicio') || ' (Bono)', 0, 1);

  for v_addon in
    select ca.addon_id, sa.nombre, round(coalesce(sa.precio, 0) * 100) as precio_cents
      from public.cita_addons ca
      join public.service_addons sa on sa.id = ca.addon_id
     where ca.cita_id = p_cita_id
  loop
    -- 'suplemento', no 'addon': ver crear_cobro_desde_cita.
    insert into public.cobro_lineas (cobro_id, tipo, ref_id, nombre, precio_cents, cantidad)
    values (v_cobro_id, 'suplemento', v_addon.addon_id, v_addon.nombre, v_addon.precio_cents, 1);
  end loop;

  for li in select * from jsonb_array_elements(v_lineas) loop
    v_nombre_li := nullif(btrim(li->>'nombre'), '');
    v_precio_li := greatest(0, coalesce((li->>'precio_cents')::int, 0));
    v_cant_li := greatest(1, coalesce((li->>'cantidad')::int, 1));
    v_ref_li := nullif(li->>'ref_id', '');
    -- El tipo lo dice la linea; 'producto' solo como valor por defecto.
    v_tipo_li := coalesce(nullif(btrim(coalesce(li->>'tipo', '')), ''), 'producto');
    if v_nombre_li is null then continue; end if;
    if v_tipo_li not in ('servicio','producto','suplemento','bono') then raise exception 'linea_tipo_invalido'; end if;
    perform public.cobro_linea_ref_valida(v_caller_negocio, v_tipo_li, v_ref_li);
    insert into public.cobro_lineas (cobro_id, tipo, ref_id, nombre, precio_cents, cantidad)
    values (v_cobro_id, v_tipo_li, v_ref_li, v_nombre_li, v_precio_li, v_cant_li);
  end loop;

  update public.citas set cobrada = true, cobro_id = v_cobro_id where id = v_cita.id;

  return v_cobro_id;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."cerrar_caja"("p_contado_efectivo_cents" integer, "p_contado_datafono_cents" integer DEFAULT NULL::integer, "p_notas" "text" DEFAULT NULL::"text", "p_contado_bizum_cents" integer DEFAULT NULL::integer) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_negocio text;
  v_rol text;
  v_sesion sesiones_caja%rowtype;
  v_efectivo integer;
  v_datafono integer;
  v_online integer;
  v_bizum integer;
  v_propinas integer;
  v_gastos integer;
  v_teorico_caja integer;
  v_descuadre integer;
  v_z integer;
begin
  select p.negocio_id, p.role into v_negocio, v_rol
  from profiles p where p.id = auth.uid();

  if v_negocio is null then
    return jsonb_build_object('ok', false, 'error', 'Usuario sin salon');
  end if;
  if v_rol not in ('owner', 'admin', 'recepcion') then
    return jsonb_build_object('ok', false, 'error', 'No tienes permiso para cerrar la caja');
  end if;
  if p_contado_efectivo_cents is null or p_contado_efectivo_cents < 0 then
    return jsonb_build_object('ok', false, 'error', 'Cuenta el efectivo antes de cerrar');
  end if;

  select * into v_sesion from sesiones_caja
  where negocio_id = v_negocio and estado = 'abierta' limit 1
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'No hay ninguna caja abierta');
  end if;

  select
    coalesce(sum(c.efectivo_cents), 0),
    coalesce(sum(c.datafono_cents), 0),
    coalesce(sum(case when coalesce(c.bizum_cents, 0) > 0 then coalesce(c.online_cents, 0) when c.metodo = 'bizum' then 0 else coalesce(c.online_cents, 0) end), 0),
    coalesce(sum(case when coalesce(c.bizum_cents, 0) > 0 then c.bizum_cents when c.metodo = 'bizum' then coalesce(c.online_cents, 0) else 0 end), 0),
    coalesce(sum(c.propina_cents), 0)
  into v_efectivo, v_datafono, v_online, v_bizum, v_propinas
  from cobros c
  where c.sesion_caja_id = v_sesion.id and c.estado = 'completado';

  v_gastos := public.gastos_efectivo_de_sesion(v_negocio, v_sesion.abierta_at);
  v_teorico_caja := v_sesion.fondo_inicial_cents + v_efectivo - v_gastos;
  v_descuadre := p_contado_efectivo_cents - v_teorico_caja;

  select coalesce(max(numero_z), 0) + 1 into v_z
  from sesiones_caja
  where negocio_id = v_negocio and ejercicio = v_sesion.ejercicio;

  update sesiones_caja set
    estado = 'cerrada',
    cerrada_at = now(),
    cerrada_por = auth.uid(),
    numero_z = v_z,
    contado_efectivo_cents = p_contado_efectivo_cents,
    contado_datafono_cents = p_contado_datafono_cents,
    contado_bizum_cents = p_contado_bizum_cents,
    teorico_efectivo_cents = v_teorico_caja,
    teorico_datafono_cents = v_datafono,
    teorico_online_cents = v_online,
    teorico_bizum_cents = v_bizum,
    teorico_propinas_cents = v_propinas,
    teorico_gastos_cents = v_gastos,
    descuadre_cents = v_descuadre,
    notas = p_notas
  where id = v_sesion.id;

  return jsonb_build_object(
    'ok', true,
    'sesion_id', v_sesion.id,
    'numero_z', v_z,
    'teorico_efectivo_cents', v_teorico_caja,
    'contado_efectivo_cents', p_contado_efectivo_cents,
    'descuadre_cents', v_descuadre,
    'teorico_datafono_cents', v_datafono,
    'teorico_online_cents', v_online,
    'teorico_bizum_cents', v_bizum,
    'teorico_propinas_cents', v_propinas,
    'gastos_efectivo_cents', v_gastos,
    'fondo_inicial_cents', v_sesion.fondo_inicial_cents
  );
end;
$$;

CREATE OR REPLACE FUNCTION "public"."caja_sesion_abierta"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_negocio text;
  v_sesion sesiones_caja%rowtype;
  v_cobros integer;
  v_efectivo integer;
begin
  v_negocio := (select my_negocio_id_text());
  if v_negocio is null then
    return jsonb_build_object('ok', false, 'error', 'Usuario sin salon');
  end if;

  select * into v_sesion from sesiones_caja
  where negocio_id = v_negocio and estado = 'abierta' limit 1;

  if not found then
    return jsonb_build_object('ok', true, 'abierta', false);
  end if;

  select count(*), coalesce(sum(efectivo_cents), 0) into v_cobros, v_efectivo from cobros
  where sesion_caja_id = v_sesion.id and estado = 'completado';

  return jsonb_build_object(
    'ok', true,
    'abierta', true,
    'sesion_id', v_sesion.id,
    'abierta_at', v_sesion.abierta_at,
    'fondo_inicial_cents', v_sesion.fondo_inicial_cents,
    'cobros', v_cobros,
    'efectivo_cents', v_efectivo,
    'gastos_efectivo_cents', public.gastos_efectivo_de_sesion(v_negocio, v_sesion.abierta_at)
  );
end;
$$;

revoke all on function public.gastos_efectivo_de_sesion(text, timestamptz) from public, anon, authenticated;

notify pgrst, 'reload schema';
