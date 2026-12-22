-- Lo que se vende al cobrar una cita sale de la estanteria, y al anular el cobro vuelve (22 dic 2026)
--
-- Que pasaba. Vender un producto suelto descontaba el stock (crear_cobro_walkin). Venderlo en el mismo cobro que una
-- cita, no: la linea se apuntaba y la estanteria seguia igual. Y anular una venta no devolvia nada. Con una tienda
-- que ensena en la web lo que queda, eso es ofrecer algo que ya no esta.
--
-- Reglas que conviene no romper:
--   * Lo que ya se apunto en la cita (cita_producto_add) salio entonces. Al cobrar solo se descuenta la diferencia.
--   * Al anular vuelve lo que ese cobro saco, ni mas ni menos: se lee de movimientos_inventario por su referencia, y
--     por eso repetirlo es inofensivo.
--   * El motivo 'Deshacer' es el que entiende la pantalla de stock (lib/inventario/stock.ts): no cuenta como compra.

create function public.stock_devolver(p_referencia uuid, p_tipo text, p_nota text)
returns integer
language plpgsql
set search_path to 'public'
as $function$
declare
  m record;
  v_van integer := 0;
begin
  for m in
    select mi.negocio_id, mi.producto_id, -sum(mi.unidades)::int as unidades
      from public.movimientos_inventario mi
     where mi.referencia_id = p_referencia and mi.referencia_tipo = p_tipo
     group by mi.negocio_id, mi.producto_id
    having sum(mi.unidades) < 0
  loop
    update public.inventario
       set unidades = unidades + m.unidades, ultima_modificacion = now(), modificado_por = (select auth.uid())
     where negocio_id = m.negocio_id and producto_id = m.producto_id;
    insert into public.movimientos_inventario (negocio_id, producto_id, tipo, unidades, motivo, creado_por, referencia_id, referencia_tipo, notas)
    values (m.negocio_id, m.producto_id, 'entrada', m.unidades, 'Deshacer', (select auth.uid()), p_referencia, p_tipo, p_nota);
    v_van := v_van + m.unidades;
  end loop;
  return v_van;
end;
$function$;
comment on function public.stock_devolver(uuid, text, text) is
  'Devuelve a la estanteria lo que saco un cobro o un vale. Repetirlo no hace nada: mira lo que queda por devolver.';

create function public.cobro_anulado_devuelve_stock()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  -- Anular manda: si la estanteria falla, el cobro se anula igual y queda dicho en los registros.
  begin
    perform public.stock_devolver(new.id, 'cobro', 'Cobro anulado');
  exception when others then
    raise warning 'stock: el cobro % se ha anulado sin devolver lo vendido (%)', new.id, sqlerrm;
  end;
  return null;
end;
$function$;
create trigger cobro_anulado_devuelve_stock
  after update of estado on public.cobros
  for each row when (old.estado = 'completado' and new.estado = 'anulado')
  execute function public.cobro_anulado_devuelve_stock();

revoke all on function public.stock_devolver(uuid, text, text) from public, anon, authenticated;
revoke all on function public.cobro_anulado_devuelve_stock() from public, anon, authenticated;
grant execute on function public.stock_devolver(uuid, text, text) to service_role;

create or replace function pg_temp.parchear(p_firma regprocedure, p_busca text, p_pone text)
returns void
language plpgsql
as $$
declare
  v_def text := pg_get_functiondef(p_firma);
  v_nuevo text := replace(v_def, p_busca, p_pone);
begin
  if v_nuevo = v_def then
    raise exception 'parchear: no aparece el texto en %: %', p_firma, left(p_busca, 80);
  end if;
  execute v_nuevo;
end;
$$;

select pg_temp.parchear('public.crear_cobro_desde_cita(uuid, text, integer, integer, integer, integer, jsonb, integer)',
  $t$  v_extra_ref uuid;
begin$t$,
  $t$  v_extra_ref uuid;
  v_uds integer;
begin$t$);

-- El enlace de antes (2F) solo miraba esta cita. Una visita de varias se cobra cita a cita y las lineas van en la
-- primera, asi que se mira la visita entera; y lo que quedo enlazado a un cobro anulado vuelve a contar.
select pg_temp.parchear('public.crear_cobro_desde_cita(uuid, text, integer, integer, integer, integer, jsonb, integer)',
  $t$  -- 2F: enlace de trazabilidad producto-usado <-> producto-cobrado (mejor esfuerzo;
  -- asigna una columna nullable, no puede romper el cobro).
  update public.cita_productos cp
  set cobro_linea_id = cl.id
  from public.cobro_lineas cl
  where cl.cobro_id = v_cobro_id
    and cl.tipo = 'producto'
    and cl.ref_id is not null
    and cp.cita_id = v_cita.id
    and cp.producto_id = cl.ref_id
    and cp.cobro_linea_id is null;$t$,
  $t$  -- 2F: lo vendido se enlaza con lo que ya se apunto en la visita, y lo que falte sale de la estanteria.
  for v_addon in
    select cl.ref_id as producto_id, (array_agg(cl.id order by cl.id))[1] as linea_id, sum(cl.cantidad)::int as unidades
      from public.cobro_lineas cl
     where cl.cobro_id = v_cobro_id and cl.tipo = 'producto' and cl.ref_id is not null
     group by cl.ref_id
     order by cl.ref_id
  loop
    with usados as (
      update public.cita_productos cp
         set cobro_linea_id = v_addon.linea_id
       where cp.producto_id = v_addon.producto_id
         and cp.cita_id in (select ci.id from public.citas ci
                             where ci.id = v_cita.id
                                or (v_cita.grupo_id is not null and ci.grupo_id = v_cita.grupo_id and ci.negocio_id = v_cita.negocio_id))
         and (cp.cobro_linea_id is null or not exists (
               select 1 from public.cobro_lineas x join public.cobros k on k.id = x.cobro_id
                where x.id = cp.cobro_linea_id and k.estado = 'completado'))
      returning cp.cantidad
    )
    select v_addon.unidades - coalesce(sum(u.cantidad), 0)::int into v_uds from usados u;

    -- Lo que ya se apunto en la cita salio de la estanteria entonces: aqui, solo la diferencia.
    if v_uds > 0 then
      update public.inventario
         set unidades = greatest(0, unidades - v_uds), ultima_modificacion = now(), modificado_por = auth.uid()
       where negocio_id = v_cita.negocio_id and producto_id = v_addon.producto_id;
      insert into public.movimientos_inventario (
        negocio_id, producto_id, tipo, unidades, motivo, creado_por, referencia_id, referencia_tipo, notas
      ) values (
        v_cita.negocio_id, v_addon.producto_id, 'salida', -v_uds, 'venta', auth.uid(), v_cobro_id, 'cobro', 'Venta al cobrar una cita'
      );
    end if;
  end loop;$t$);
