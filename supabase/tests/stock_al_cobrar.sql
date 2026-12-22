-- Prueba de 20261222185000 y 20261222187000: lo que se vende al cobrar sale de la estanteria, y al anular vuelve.
--
-- Solo sobre la copia restaurada, nunca sobre produccion:
--   CONSERVAR_CONTENEDOR=1 node scripts/restaurar-bd-prueba.mjs
--   podman exec -i mecha-restauracion-prueba psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 \
--     < supabase/tests/stock_al_cobrar.sql
-- Todo va en una transaccion que se deshace. Si algo no cuadra, para con el texto de lo que esperaba.

begin;
set local client_min_messages = notice;

create function pg_temp.comprobar(p_que text, p_ok boolean) returns void language plpgsql as $$
begin
  if p_ok is not true then raise exception 'FALLA: %', p_que; end if;
  raise notice 'ok  %', p_que;
end $$;
create function pg_temp.falla(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return 'no ha fallado';
exception when others then return sqlerrm;
end $$;
create temp table t(clave text primary key, valor text);
grant all on t to public;
create function pg_temp.v(p text) returns text language sql stable as $$ select valor from t where clave = p $$;
create function pg_temp.pon(p text, x text) returns void language sql as $$
  insert into t values (p, x) on conflict (clave) do update set valor = excluded.valor $$;
create function pg_temp.quedan() returns integer language sql volatile security definer as $$
  select i.unidades from public.inventario i where i.producto_id = (select valor from t where clave = 'cera')::uuid $$;
create function pg_temp.cera(p_uds integer) returns jsonb language sql stable as $$
  select jsonb_build_array(jsonb_build_object('nombre', 'Cera', 'precio_cents', 1200, 'cantidad', p_uds, 'tipo', 'producto', 'ref_id', (select valor from t where clave = 'cera'))) $$;

do $$
declare a uuid := gen_random_uuid(); n text; x uuid; g uuid := gen_random_uuid(); corte uuid; prof uuid; ini timestamptz := date_trunc('hour', now()) + interval '40 days'; k int := 0; c text;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
    (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'stock-duena@prueba.invalid', '{"salon":"Stock Prueba","nombre":"Ana"}', now(), now());
  select negocio_id into n from public.profiles where id = a;
  perform set_config('mecha.identity_ctx', '1', true);
  update public.profiles set plan = 'estudio' where negocio_id = n;
  perform set_config('mecha.identity_ctx', '', true);
  insert into t values ('a', a), ('n', n);
  insert into public.servicios (negocio_id, nombre, precio, duracion_activa_min, activo) values (n, 'Corte', 15, 30, true) returning id into corte;
  insert into public.profesionales (negocio_id, nombre, color, activo) values (n, 'Dani', '#111111', true) returning id into prof;
  insert into public.clientes (negocio_id, nombre, telefono) values (n, 'Lucas Prueba', '600100001') returning id into x; insert into t values ('lucas', x);
  insert into public.productos (negocio_id, nombre, precio_cents) values (n, 'Cera', 1200) returning id into x; insert into t values ('cera', x);
  insert into public.inventario (negocio_id, producto_id, unidades) values (n, x, 20) on conflict (negocio_id, producto_id) do update set unidades = 20;
  foreach c in array array['c1', 'c2', 'g1', 'g2', 'c3', 'b1', 'b2'] loop
    insert into public.citas (negocio_id, cliente_id, servicio_id, profesional_id, inicio, fin, fin_activa, estado, canal, grupo_id)
    values (n, pg_temp.v('lucas')::uuid, corte, prof, ini + make_interval(hours => k), ini + make_interval(hours => k, mins => 30), ini + make_interval(hours => k, mins => 30), 'confirmada', 'manual',
            case when c like 'g%' then g end) returning id into x;
    insert into t values (c, x);
    k := k + 1;
  end loop;
  insert into public.bonos (negocio_id, cliente_id, servicio_id, sesiones_totales, sesiones_disponibles, precio_cents)
  values (n, pg_temp.v('lucas')::uuid, corte, 5, 5, 6000) returning id into x;
  insert into t values ('bono', x);
end $$;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.v('a'), 'role', 'authenticated')::text, true) is not null;
select set_config('request.jwt.claim.sub', pg_temp.v('a'), true) is not null;

-- 1. Con una cita, igual que en el mostrador.
select pg_temp.pon('k1', public.crear_cobro_desde_cita(pg_temp.v('c1')::uuid, 'efectivo', 0, 0, null, null, pg_temp.cera(2))::text);
select pg_temp.comprobar('dos ceras vendidas con un corte: quedan 18', pg_temp.quedan() = 18);
select pg_temp.comprobar('y queda apuntado de donde salieron', exists (select 1 from public.movimientos_inventario m
  where m.referencia_id = pg_temp.v('k1')::uuid and m.referencia_tipo = 'cobro' and m.unidades = -2 and m.motivo = 'venta' and m.tipo = 'salida'));
select pg_temp.comprobar('anularlo las devuelve', public.anular_cobro(pg_temp.v('c1')::uuid, 'era con tarjeta')->>'ok' = 'true' and pg_temp.quedan() = 20);
select pg_temp.comprobar('anular dos veces no las devuelve dos veces', public.anular_cobro(pg_temp.v('c1')::uuid, 'otra vez')->>'error' = 'cobro_no_encontrado' and pg_temp.quedan() = 20);
select public.crear_cobro_desde_cita(pg_temp.v('c1')::uuid, 'datafono', 0, 0, null, null, pg_temp.cera(2)) is not null;
select pg_temp.comprobar('cobrado otra vez, salen otra vez', pg_temp.quedan() = 18);

-- 2. Lo que ya se apunto en la cita salio entonces.
select public.cita_producto_add(pg_temp.v('c2')::uuid, pg_temp.v('cera')::uuid) is null;
select pg_temp.comprobar('al apuntarla en la cita sale una', pg_temp.quedan() = 17);
select public.crear_cobro_desde_cita(pg_temp.v('c2')::uuid, 'efectivo', 0, 0, null, null, pg_temp.cera(3)) is not null;
select pg_temp.comprobar('al cobrar tres, salen solo las dos que faltaban', pg_temp.quedan() = 15);
select pg_temp.comprobar('al anular vuelven esas dos: la otra sigue en la cita', public.anular_cobro(pg_temp.v('c2')::uuid, 'se equivoco')->>'ok' = 'true' and pg_temp.quedan() = 17);
select public.crear_cobro_desde_cita(pg_temp.v('c2')::uuid, 'efectivo', 0, 0, null, null, pg_temp.cera(1)) is not null;
select pg_temp.comprobar('y al cobrar solo esa, no sale ninguna mas', pg_temp.quedan() = 17);

-- 3. Una visita de dos citas: las lineas van en el primer cobro, aunque se apuntaran en la segunda.
select public.cita_producto_add(pg_temp.v('g2')::uuid, pg_temp.v('cera')::uuid) is null;
select pg_temp.comprobar('apuntada en la segunda', pg_temp.quedan() = 16);
select public.crear_cobro_desde_cita(pg_temp.v('g1')::uuid, 'efectivo', 0, 0, null, null, pg_temp.cera(1)) is not null;
select public.crear_cobro_desde_cita(pg_temp.v('g2')::uuid, 'efectivo') is not null;
select pg_temp.comprobar('no sale dos veces', pg_temp.quedan() = 16);

-- 4. Una venta de mostrador, y una linea que no es de ningun producto.
select pg_temp.pon('k4', public.crear_cobro_walkin(pg_temp.cera(4), 'efectivo', 0, 0, null, pg_temp.v('lucas')::uuid)::text);
select pg_temp.comprobar('en el mostrador sigue saliendo una vez', pg_temp.quedan() = 12);
select pg_temp.comprobar('y ahora tambien vuelve al anular', public.anular_venta(pg_temp.v('k4')::uuid, 'se equivoco')->>'ok' = 'true' and pg_temp.quedan() = 16);
select public.crear_cobro_desde_cita(pg_temp.v('c3')::uuid, 'efectivo', 0, 0, null, null, '[{"nombre":"Peine","precio_cents":300,"cantidad":1,"tipo":"producto"}]') is not null;
select pg_temp.comprobar('una linea sin producto no toca nada', pg_temp.quedan() = 16);
select pg_temp.comprobar('nadie devuelve stock a mano', pg_temp.falla(format('select public.stock_devolver(%L, ''cobro'', ''x'')', pg_temp.v('k1'))) like '%permission denied%');
reset role;

-- 5. Todo lo movido cuadra con lo que queda.
select pg_temp.comprobar('los movimientos suman lo que falta', 20 + (select sum(m.unidades) from public.movimientos_inventario m where m.producto_id = pg_temp.v('cera')::uuid) = pg_temp.quedan());

-- 6. Un reembolso no devuelve nada (la persona puede quedarse el producto), y si la estanteria falla se anula igual.
set local role authenticated;
select pg_temp.pon('k5', public.crear_cobro_walkin(pg_temp.cera(1), 'efectivo', 0, 0, null, null)::text);
select pg_temp.pon('k6', public.crear_cobro_walkin(pg_temp.cera(1), 'efectivo', 0, 0, null, null)::text);
reset role;
select set_config('mecha.cobro_ctx', '1', true) is not null;
update public.cobros set estado = 'reembolsado' where id = pg_temp.v('k5')::uuid;
select set_config('mecha.cobro_ctx', '', true) is not null;
select pg_temp.comprobar('reembolsado, se queda fuera', pg_temp.quedan() = 14);
alter table public.movimientos_inventario add constraint romper check (tipo <> 'entrada') not valid;
set local role authenticated;
select pg_temp.comprobar('un fallo del stock no impide anular', public.anular_venta(pg_temp.v('k6')::uuid, 'se equivoco')->>'ok' = 'true' and pg_temp.quedan() = 14);
reset role;
alter table public.movimientos_inventario drop constraint romper;

-- 7. Quien paga la cita con un bono y se lleva algo tambien se lo lleva de la estanteria.
set local role authenticated;
select public.consumir_bono_cita(pg_temp.v('b1')::uuid, pg_temp.v('bono')::uuid, 0, pg_temp.cera(2), 0, 'efectivo') is not null;
select pg_temp.comprobar('con un bono, dos ceras: quedan 12', pg_temp.quedan() = 12);
select pg_temp.comprobar('al anular vuelven', public.anular_cobro(pg_temp.v('b1')::uuid, 'se equivoco')->>'ok' = 'true' and pg_temp.quedan() = 14);
select public.cita_producto_add(pg_temp.v('b2')::uuid, pg_temp.v('cera')::uuid) is null;
select public.consumir_bono_cita(pg_temp.v('b2')::uuid, pg_temp.v('bono')::uuid, 0, pg_temp.cera(1), 0, 'efectivo') is not null;
select pg_temp.comprobar('la que ya se apunto en la cita no sale dos veces', pg_temp.quedan() = 13);

-- 8. Vender mas de lo que queda: el stock no baja de cero, y al anular vuelve solo lo que salio.
reset role;
update public.inventario set unidades = 1 where producto_id = pg_temp.v('cera')::uuid;
select pg_temp.pon('desde', (select coalesce(sum(m.unidades), 0)::text from public.movimientos_inventario m where m.producto_id = pg_temp.v('cera')::uuid));
set local role authenticated;
select pg_temp.pon('k7', public.crear_cobro_walkin(pg_temp.cera(1), 'efectivo', 0, 0, null, null)::text);
select pg_temp.pon('k8', public.crear_cobro_walkin(pg_temp.cera(1), 'efectivo', 0, 0, null, null)::text);
select pg_temp.comprobar('vendida dos veces, quedan cero', pg_temp.quedan() = 0);
select pg_temp.comprobar('se apunta que faltaba', exists (select 1 from public.movimientos_inventario m
  where m.referencia_id = pg_temp.v('k8')::uuid and m.tipo = 'ajuste' and m.unidades = 1 and m.motivo = 'Ajuste'));
select pg_temp.comprobar('anular la segunda no inventa una', public.anular_venta(pg_temp.v('k8')::uuid, 'se cobro dos veces')->>'ok' = 'true' and pg_temp.quedan() = 0);
select pg_temp.comprobar('anular la primera devuelve la suya', public.anular_venta(pg_temp.v('k7')::uuid, 'se la quedo')->>'ok' = 'true' and pg_temp.quedan() = 1);
select pg_temp.comprobar('de tres con una en la estanteria, vuelve una', public.anular_venta(public.crear_cobro_walkin(pg_temp.cera(3), 'efectivo', 0, 0, null, null), 'se equivoco')->>'ok' = 'true' and pg_temp.quedan() = 1);
reset role;
select pg_temp.comprobar('y los movimientos siguen sumando lo que hay', (select sum(m.unidades) from public.movimientos_inventario m where m.producto_id = pg_temp.v('cera')::uuid) = pg_temp.v('desde')::int);
-- 9. Se corta la red al cobrar en el mostrador y se vuelve a mandar: es la misma venta.
reset role;
update public.inventario set unidades = 5 where producto_id = pg_temp.v('cera')::uuid;
set local role authenticated;
select pg_temp.pon('clave', gen_random_uuid()::text);
select pg_temp.pon('k9', public.crear_cobro_walkin(p_lineas => pg_temp.cera(1), p_metodo => 'efectivo', p_clave => pg_temp.v('clave')::uuid)::text);
select pg_temp.comprobar('repetida devuelve el mismo cobro', public.crear_cobro_walkin(p_lineas => pg_temp.cera(1), p_metodo => 'efectivo', p_clave => pg_temp.v('clave')::uuid)::text = pg_temp.v('k9'));
select pg_temp.comprobar('y sale una vez de la estanteria', pg_temp.quedan() = 4);
select pg_temp.comprobar('con otra clave, o sin ella, es otra venta', public.crear_cobro_walkin(p_lineas => pg_temp.cera(1), p_metodo => 'efectivo', p_clave => gen_random_uuid())::text <> pg_temp.v('k9')
  and public.crear_cobro_walkin(pg_temp.cera(1), 'efectivo') is not null and pg_temp.quedan() = 2);
select pg_temp.comprobar('la clave de un cobro no lo hace pasar por un pago de internet', public.anular_venta(pg_temp.v('k9')::uuid, 'se equivoco')->>'ok' = 'true' and pg_temp.quedan() = 3);
reset role;
select pg_temp.comprobar('solo hay una funcion para cobrar en el mostrador', (select count(*) from pg_proc where proname = 'crear_cobro_walkin' and pronamespace = 'public'::regnamespace) = 1);
select pg_temp.comprobar('y no la puede llamar cualquiera', not has_function_privilege('anon', 'public.crear_cobro_walkin(jsonb, text, integer, integer, uuid, uuid, uuid)', 'execute'));
select pg_temp.comprobar('dos cobros a la vez de un presupuesto se esperan', pg_get_functiondef('public.crear_cobro_desde_presupuesto(uuid, text, integer, integer)'::regprocedure) ~ 'p_presupuesto_id for update;');
select pg_temp.comprobar('nadie saca stock a mano', has_function_privilege('authenticated', 'public.stock_sacar(text, uuid, integer, text, uuid, text, text)', 'execute') = false
  and has_function_privilege('anon', 'public.stock_vendido_en_cita(uuid, uuid)', 'execute') = false);

select 'TODO BIEN';
rollback;
