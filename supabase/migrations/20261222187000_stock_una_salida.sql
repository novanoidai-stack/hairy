-- Lo que se vende sale de la estanteria por una sola puerta (22 dic 2026)
--
-- Que pasaba, despues de 20261222185000:
--   * Quien paga la cita con un bono y se lleva un producto pasa por consumir_bono_cita, y ahi el stock seguia igual: la
--     tienda ofrecia en la web una unidad que ya no estaba.
--   * El stock no baja de cero, pero el movimiento apuntaba la venta entera. Con una unidad vendida dos veces por error,
--     anular la segunda devolvia una que no habia salido, y la web volvia a ofrecerla.
--   * Si se cortaba la red al cobrar una venta de mostrador, quien cobra no sabia si habia entrado; repetirla la vendia dos
--     veces. Con una cita no pasa: la segunda vez el servidor contesta que ya esta cobrada. Con un presupuesto tampoco,
--     salvo que las dos llegaran a la vez: ninguna lo bloqueaba antes de mirar.
--
-- Que hace esto. Todo lo que se vende o se regala sale por stock_sacar(). Si se vende mas de lo que quedaba, lo que
-- faltaba se apunta como ajuste con la misma referencia: los movimientos suman siempre lo que hay, y stock_devolver()
-- devuelve lo que salio de verdad. Y cada venta de mostrador lleva una clave: la misma otra vez devuelve el cobro que ya
-- se hizo, sin vender nada.

create function public.stock_sacar(
  p_negocio_id text, p_producto_id uuid, p_unidades integer, p_motivo text, p_referencia uuid, p_tipo text, p_nota text)
returns void
language plpgsql
set search_path to 'public'
as $function$
declare
  v_habia integer;
begin
  select i.unidades into v_habia from public.inventario i
   where i.negocio_id = p_negocio_id and i.producto_id = p_producto_id for update;
  update public.inventario
     set unidades = greatest(0, unidades - p_unidades), ultima_modificacion = now(), modificado_por = (select auth.uid())
   where negocio_id = p_negocio_id and producto_id = p_producto_id;
  insert into public.movimientos_inventario (negocio_id, producto_id, tipo, unidades, motivo, creado_por, referencia_id, referencia_tipo, notas)
  values (p_negocio_id, p_producto_id, 'salida', -p_unidades, p_motivo, (select auth.uid()), p_referencia, p_tipo, p_nota);
  if v_habia < p_unidades then
    insert into public.movimientos_inventario (negocio_id, producto_id, tipo, unidades, motivo, creado_por, referencia_id, referencia_tipo, notas)
    values (p_negocio_id, p_producto_id, 'ajuste', p_unidades - greatest(0, v_habia), 'Ajuste', (select auth.uid()), p_referencia, p_tipo,
            'Se vendió más de lo que quedaba');
  end if;
end;
$function$;
comment on function public.stock_sacar(text, uuid, integer, text, uuid, text, text) is
  'Saca de la estanteria lo que se vende o se regala. Nadie mas descuenta stock por una venta.';

create function public.stock_vendido_en_cita(p_cobro_id uuid, p_cita_id uuid)
returns void
language plpgsql
set search_path to 'public'
as $function$
declare
  v_cita public.citas%rowtype;
  v_p record;
  v_uds integer;
begin
  select * into v_cita from public.citas where id = p_cita_id;
  -- Una visita de varias citas se cobra cita a cita y los productos van en la primera, asi que se mira la visita entera;
  -- y lo que quedo enlazado a un cobro anulado vuelve a contar.
  for v_p in
    select cl.ref_id as producto_id, (array_agg(cl.id order by cl.id))[1] as linea_id, sum(cl.cantidad)::int as unidades
      from public.cobro_lineas cl
     where cl.cobro_id = p_cobro_id and cl.tipo = 'producto' and cl.ref_id is not null
     group by cl.ref_id
     order by cl.ref_id
  loop
    with usados as (
      update public.cita_productos cp
         set cobro_linea_id = v_p.linea_id
       where cp.producto_id = v_p.producto_id
         and cp.cita_id in (select ci.id from public.citas ci
                             where ci.id = v_cita.id
                                or (v_cita.grupo_id is not null and ci.grupo_id = v_cita.grupo_id and ci.negocio_id = v_cita.negocio_id))
         and (cp.cobro_linea_id is null or not exists (
               select 1 from public.cobro_lineas x join public.cobros k on k.id = x.cobro_id
                where x.id = cp.cobro_linea_id and k.estado = 'completado'))
      returning cp.cantidad
    )
    select v_p.unidades - coalesce(sum(u.cantidad), 0)::int into v_uds from usados u;

    -- Lo que ya se apunto en la cita salio de la estanteria entonces: aqui, solo la diferencia.
    if v_uds > 0 then
      perform public.stock_sacar(v_cita.negocio_id, v_p.producto_id, v_uds, 'venta', p_cobro_id, 'cobro', 'Venta al cobrar una cita');
    end if;
  end loop;
end;
$function$;
comment on function public.stock_vendido_en_cita(uuid, uuid) is
  'Saca de la estanteria los productos del cobro de una cita que no se hubieran apuntado ya en ella. La llaman las funciones que cobran citas.';

revoke all on function public.stock_sacar(text, uuid, integer, text, uuid, text, text) from public, anon, authenticated;
revoke all on function public.stock_vendido_en_cita(uuid, uuid) from public, anon, authenticated;
grant execute on function public.stock_sacar(text, uuid, integer, text, uuid, text, text) to service_role;
grant execute on function public.stock_vendido_en_cita(uuid, uuid) to service_role;

-- Como parchear, pero de un trozo entero: desde un texto hasta otro, los dos incluidos.
create or replace function pg_temp.cambiar_trozo(p_firma regprocedure, p_desde text, p_hasta text, p_pone text)
returns void
language plpgsql
as $$
declare
  v_def text := pg_get_functiondef(p_firma);
  v_ini integer := position(p_desde in v_def);
  v_fin integer;
begin
  if v_ini = 0 then raise exception 'cambiar_trozo: no aparece el principio en %', p_firma; end if;
  v_fin := position(p_hasta in substr(v_def, v_ini));
  if v_fin = 0 then raise exception 'cambiar_trozo: no aparece el final en %', p_firma; end if;
  execute left(v_def, v_ini - 1) || p_pone || substr(v_def, v_ini + v_fin - 1 + length(p_hasta));
end;
$$;

-- Cobrar una cita: lo de 20261222185000, por la puerta nueva.
select pg_temp.cambiar_trozo('public.crear_cobro_desde_cita(uuid, text, integer, integer, integer, integer, jsonb, integer)',
  $t$  -- 2F: lo vendido se enlaza con lo que ya se apunto en la visita$t$,
  $t$    end if;
  end loop;$t$,
  $t$  -- 2F: lo vendido se enlaza con lo que ya se apunto en la visita, y lo que falte sale de la estanteria.
  perform public.stock_vendido_en_cita(v_cobro_id, v_cita.id);$t$);
select pg_temp.cambiar_trozo('public.crear_cobro_desde_cita(uuid, text, integer, integer, integer, integer, jsonb, integer)',
  $t$  v_extra_ref uuid;
  v_uds integer;$t$, $t$v_uds integer;$t$, $t$  v_extra_ref uuid;$t$);

-- Pagarla con un bono.
select pg_temp.cambiar_trozo('public.consumir_bono_cita(uuid, uuid, integer, jsonb, integer, text)',
  $t$  update public.citas set cobrada = true, cobro_id = v_cobro_id where id = v_cita.id;$t$, $t$where id = v_cita.id;$t$,
  $t$  perform public.stock_vendido_en_cita(v_cobro_id, v_cita.id);

  update public.citas set cobrada = true, cobro_id = v_cobro_id where id = v_cita.id;$t$);

-- Y una venta de mostrador.
select pg_temp.cambiar_trozo('public.crear_cobro_walkin(jsonb, text, integer, integer, uuid, uuid)',
  $t$      update public.inventario
         set unidades = greatest(0, unidades - $t$,
  $t$'venta', auth.uid(), v_cobro_id, 'cobro', 'Venta en POS / Caja'
      );$t$,
  $t$      perform public.stock_sacar(v_negocio, v_ref_id, coalesce((v_linea->>'cantidad')::integer, 1), 'venta', v_cobro_id, 'cobro',
                                 'Venta en POS / Caja');$t$);

-- La clave. La funcion cambia de parametros, asi que la vieja se quita: con las dos, PostgREST no sabe a cual llamar.
select pg_temp.cambiar_trozo('public.crear_cobro_walkin(jsonb, text, integer, integer, uuid, uuid)',
  $t$p_cliente_id uuid DEFAULT NULL::uuid)$t$, $t$ RETURNS uuid$t$,
  $t$p_cliente_id uuid DEFAULT NULL::uuid, p_clave uuid DEFAULT NULL::uuid)
 RETURNS uuid$t$);
drop function public.crear_cobro_walkin(jsonb, text, integer, integer, uuid, uuid);
select pg_temp.cambiar_trozo('public.crear_cobro_walkin(jsonb, text, integer, integer, uuid, uuid, uuid)',
  $t$  if v_negocio is null then raise exception 'sin_perfil'; end if;$t$, $t$end if;$t$,
  $t$  if v_negocio is null then raise exception 'sin_perfil'; end if;

  -- La misma venta otra vez: la respuesta se perdio por el camino y quien cobra la ha vuelto a mandar.
  if p_clave is not null then
    perform pg_advisory_xact_lock(hashtextextended('venta:' || p_clave, 0));
    select c.id into v_cobro_id from public.cobros c where c.idempotency_key = 'venta:' || p_clave and c.negocio_id = v_negocio;
    if found then return v_cobro_id; end if;
  end if;$t$);
select pg_temp.cambiar_trozo('public.crear_cobro_walkin(jsonb, text, integer, integer, uuid, uuid, uuid)',
  $t$    efectivo_cents, datafono_cents, online_cents, bizum_cents, origen, estado$t$, $t$) values ($t$,
  $t$    efectivo_cents, datafono_cents, online_cents, bizum_cents, origen, estado, idempotency_key
  ) values ($t$);
select pg_temp.cambiar_trozo('public.crear_cobro_walkin(jsonb, text, integer, integer, uuid, uuid, uuid)',
  $t$    'pos', 'completado'$t$, $t$returning id into v_cobro_id;$t$,
  $t$    'pos', 'completado', 'venta:' || p_clave
  ) returning id into v_cobro_id;$t$);
revoke all on function public.crear_cobro_walkin(jsonb, text, integer, integer, uuid, uuid, uuid) from public, anon;
grant execute on function public.crear_cobro_walkin(jsonb, text, integer, integer, uuid, uuid, uuid) to authenticated, service_role;

-- Un presupuesto se bloquea antes de mirar si esta cobrado.
select pg_temp.cambiar_trozo('public.crear_cobro_desde_presupuesto(uuid, text, integer, integer)',
  $t$  select * into v_pre from public.presupuestos$t$, $t$where id = p_presupuesto_id;$t$,
  $t$  select * into v_pre from public.presupuestos where id = p_presupuesto_id for update;$t$);
