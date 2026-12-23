-- Prueba de 20261223093000: lo que se paga con tarjeta regalo no falta en el cajon, y al anular vuelve a la tarjeta.
--
-- Solo sobre la copia restaurada, nunca sobre produccion:
--   CONSERVAR_CONTENEDOR=1 node scripts/restaurar-bd-prueba.mjs
--   podman exec -i mecha-restauracion-prueba psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 \
--     < supabase/tests/tarjeta_regalo_en_la_caja.sql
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
create function pg_temp.soy(p text) returns boolean language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.v(p), 'role', 'authenticated')::text, true) is not null
     and set_config('request.jwt.claim.sub', pg_temp.v(p), true) is not null $$;

create function pg_temp.saldo(p text) returns integer language sql volatile security definer as $$
  select g.saldo_actual_cents from public.tarjetas_regalo g where g.id = (select valor from t where clave = p)::uuid $$;
-- Lo que puso la tarjeta en un cobro. Null si no lo ha tocado.
create function pg_temp.puso(p_tarjeta text, p_cobro text) returns integer language sql volatile security definer as $$
  select -m.importe_cents from public.tarjetas_regalo_movimientos m
   where m.tarjeta_id = (select valor from t where clave = p_tarjeta)::uuid and m.cobro_id = (select valor from t where clave = p_cobro)::uuid and m.importe_cents < 0 $$;
create function pg_temp.vende(p text, p_cents integer, p_metodo text) returns void language plpgsql as $$
begin
  perform pg_temp.pon(p, public.vender_tarjeta_regalo(null, p_cents, p_metodo, 'TR-PRUEBA-' || p)::text);
end $$;
create function pg_temp.venta_de(p text) returns uuid language sql volatile security definer as $$
  select m.cobro_id from public.tarjetas_regalo_movimientos m where m.tarjeta_id = (select valor from t where clave = p)::uuid and m.importe_cents > 0 order by m.created_at limit 1 $$;
-- Cobra una cita y apunta su cobro como k_<cita>.
create function pg_temp.cobra(p_cita text, p_metodo text, p_propina integer default 0, p_efectivo integer default null, p_datafono integer default null) returns void language plpgsql as $$
begin
  perform pg_temp.pon('k_' || p_cita, public.crear_cobro_desde_cita(pg_temp.v(p_cita)::uuid, p_metodo, p_propina, 0, p_efectivo, p_datafono)::text);
end $$;
create function pg_temp.paga(p_tarjeta text, p_citas text[], p_cents integer) returns integer language sql as $$
  select public.pagar_con_tarjeta_regalo(pg_temp.v(p_tarjeta)::uuid, (select array_agg(pg_temp.v('k_' || x.c)::uuid order by x.n) from unnest(p_citas) with ordinality as x(c, n)), p_cents) $$;
create function pg_temp.caja(p text) returns integer language sql volatile as $$ select (public.caja_sesion_abierta()->>p)::integer $$;

do $$
declare duena uuid := gen_random_uuid(); otra uuid := gen_random_uuid(); n text; x uuid; prof uuid; corte uuid; barba uuid; cejas uuid;
        ini timestamptz := date_trunc('hour', now()) + interval '40 days'; k int := 0; c text;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
    (duena, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'regalo-duena@prueba.invalid', '{"salon":"Regalo Prueba","nombre":"Ana"}', now(), now()),
    (otra, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'regalo-otra@prueba.invalid', '{"salon":"Otra Prueba","nombre":"Eva"}', now(), now());
  select negocio_id into n from public.profiles where id = duena;
  perform set_config('mecha.identity_ctx', '1', true);
  update public.profiles set plan = 'estudio' where id in (duena, otra);
  perform set_config('mecha.identity_ctx', '', true);
  insert into t values ('duena', duena), ('otra', otra), ('n', n);
  insert into public.servicios (negocio_id, nombre, precio, duracion_activa_min, activo) values (n, 'Corte', 17, 30, true) returning id into corte;
  insert into public.servicios (negocio_id, nombre, precio, duracion_activa_min, activo) values (n, 'Barba', 13, 30, true) returning id into barba;
  insert into public.servicios (negocio_id, nombre, precio, duracion_activa_min, activo) values (n, 'Cejas', 5, 30, true) returning id into cejas;
  insert into public.profesionales (negocio_id, nombre, color, activo) values (n, 'Dani', '#111111', true) returning id into prof;
  insert into public.clientes (negocio_id, nombre, telefono) values (n, 'Lucas Prueba', '600100001') returning id into x; insert into t values ('lucas', x);
  foreach c in array array['corte1', 'corte2', 'barba2', 'cejas2', 'senal', 'mixto', 'datafono', 'bizum', 'viejo1', 'viejo2', 'suelta'] loop
    insert into public.citas (negocio_id, cliente_id, servicio_id, profesional_id, inicio, fin, fin_activa, estado, canal)
    values (n, x, case when c like 'barba%' or c in ('datafono', 'viejo2') then barba when c like 'cejas%' or c = 'bizum' then cejas else corte end, prof,
            ini + make_interval(hours => k), ini + make_interval(hours => k, mins => 30), ini + make_interval(hours => k, mins => 30), 'confirmada', 'manual') returning id into x;
    insert into t values (c, x);
    select valor::uuid into x from t where clave = 'lucas';
    k := k + 1;
  end loop;
  insert into public.pagos (negocio_id, cita_id, cliente_id, tipo, importe_cents, estado, metodo)
  values (n, (select valor from t where clave = 'senal')::uuid, x, 'senal', 500, 'pagado', 'online');
end $$;

set local role authenticated;
select pg_temp.soy('duena');
select pg_temp.comprobar('se abre la caja con 100 de cambio', public.abrir_caja(10000)->>'ok' = 'true');

-- 1. Venderla mete dinero en el cajon. Gastarla, no.
select pg_temp.vende('A', 5000, 'efectivo');
select pg_temp.comprobar('vendida en efectivo: hay 50 mas y nada pagado con tarjetas', pg_temp.caja('efectivo_cents') = 5000 and pg_temp.caja('regalo_cents') = 0);
select pg_temp.cobra('corte1', 'efectivo');
select pg_temp.comprobar('un corte de 17 lo paga entero la tarjeta', pg_temp.paga('A', '{corte1}', 1700) = 1700 and pg_temp.saldo('A') = 3300);
select pg_temp.comprobar('y en el cajon no falta nada', pg_temp.caja('efectivo_cents') = 5000 and pg_temp.caja('regalo_cents') = 1700);
select pg_temp.comprobar('repetir la llamada no gasta dos veces', pg_temp.paga('A', '{corte1}', 1700) = 1700 and pg_temp.saldo('A') = 3300);
select pg_temp.comprobar('ni pidiendo mas de lo que vale', pg_temp.paga('A', '{corte1}', 3000) = 1700 and pg_temp.saldo('A') = 3300);

-- 2. Varias citas en un ticket: de cada una, lo que vale. La propina no la paga la tarjeta.
select pg_temp.cobra('corte2', 'efectivo', 200);
select pg_temp.comprobar('cobrada solo la primera, pone lo de esa', pg_temp.paga('A', '{corte2}', 3300) = 1700 and pg_temp.saldo('A') = 1600);
select pg_temp.cobra('barba2', 'efectivo');
select pg_temp.cobra('cejas2', 'efectivo');
select pg_temp.comprobar('al cobrar las demas sigue por donde iba', pg_temp.paga('A', '{corte2,barba2,cejas2}', 3300) = 3300 and pg_temp.saldo('A') = 0);
select pg_temp.comprobar('17, 13 y 3', pg_temp.puso('A', 'k_corte2') = 1700 and pg_temp.puso('A', 'k_barba2') = 1300 and pg_temp.puso('A', 'k_cejas2') = 300);
select pg_temp.comprobar('en otro orden tampoco gasta mas', pg_temp.paga('A', '{cejas2,barba2,corte2}', 3300) = 3300 and pg_temp.saldo('A') = 0);
select pg_temp.comprobar('de 37 en efectivo entran 4: la propina y lo que no llego a pagar', pg_temp.caja('efectivo_cents') = 5400 and pg_temp.caja('regalo_cents') = 5000);

-- 3. Con senal, dividido, con datafono y con Bizum.
select pg_temp.vende('B', 2000, 'datafono');
select pg_temp.cobra('senal', 'efectivo', 100);
select pg_temp.comprobar('la senal ya estaba pagada: de 17 paga 12', pg_temp.paga('B', '{senal}', 2000) = 1200);
select pg_temp.cobra('mixto', 'mixto', 0, 1000, 700);
select pg_temp.comprobar('dividido, paga lo que no fue en efectivo', pg_temp.paga('B', '{mixto}', 2000) = 700 and pg_temp.saldo('B') = 100);
select pg_temp.cobra('datafono', 'datafono');
select pg_temp.comprobar('con datafono, lo que queda en la tarjeta', pg_temp.paga('B', '{datafono}', 100) = 100 and pg_temp.saldo('B') = 0);
select pg_temp.vende('C', 4000, 'bizum');
select pg_temp.cobra('bizum', 'bizum');
select pg_temp.comprobar('con Bizum tambien', pg_temp.paga('C', '{bizum}', 200) = 200 and pg_temp.saldo('C') = 3800);
select pg_temp.comprobar('en efectivo solo entran la propina y la parte en efectivo', pg_temp.caja('efectivo_cents') = 5400 + 100 + 1000 and pg_temp.caja('regalo_cents') = 5000 + 2000 + 200);

-- 4. Una pagina de antes apunta todo en el primer cobro, aunque valga menos. La caja cuadra igual.
select pg_temp.cobra('viejo1', 'efectivo');
select pg_temp.cobra('viejo2', 'efectivo');
select public.aplicar_tarjeta_regalo_a_cobro(pg_temp.v('C')::uuid, pg_temp.v('k_viejo1')::uuid, 2500) is null;
select pg_temp.comprobar('de 30 pone 25 y entran 5', pg_temp.caja('efectivo_cents') = 6500 + 500 and pg_temp.caja('regalo_cents') = 7200 + 2500 and pg_temp.saldo('C') = 1300);

-- 5. Lo que no puede ser. Y si no puede ser, no se apunta nada a medias.
select pg_temp.cobra('suelta', 'efectivo');
select pg_temp.comprobar('sin saldo no paga', pg_temp.falla($$select pg_temp.paga('C', '{suelta}', 1700)$$) = 'saldo_insuficiente' and pg_temp.saldo('C') = 1300 and pg_temp.puso('C', 'k_suelta') is null);
select pg_temp.comprobar('sin importe tampoco', pg_temp.falla($$select pg_temp.paga('C', '{suelta}', 0)$$) = 'importe_invalido');
select pg_temp.comprobar('ni un cobro que no existe', pg_temp.falla(format('select public.pagar_con_tarjeta_regalo(%L, array[%L, gen_random_uuid()]::uuid[], 100)', pg_temp.v('C'), pg_temp.v('k_suelta'))) = 'cobro_no_encontrado'
  and pg_temp.falla(format('select public.pagar_con_tarjeta_regalo(%L, ''{}'', 100)', pg_temp.v('C'))) = 'cobro_no_encontrado' and pg_temp.saldo('C') = 1300);
reset role;
update public.tarjetas_regalo set fecha_caducidad = now() - interval '1 day' where id = pg_temp.v('C')::uuid;
set local role authenticated;
select pg_temp.comprobar('caducada no paga', pg_temp.falla($$select pg_temp.paga('C', '{suelta}', 100)$$) = 'tarjeta_caducada');
select pg_temp.comprobar('pero repetir lo que pago antes de caducar no falla', pg_temp.paga('C', '{bizum}', 200) = 200);
reset role;
update public.tarjetas_regalo set fecha_caducidad = null where id = pg_temp.v('C')::uuid;
set local role authenticated;
select pg_temp.soy('otra');
select pg_temp.comprobar('desde otro negocio, no', pg_temp.falla($$select pg_temp.paga('C', '{suelta}', 100)$$) = 'otro_negocio');
select pg_temp.pon('k_ajena', public.crear_cobro_walkin('[{"nombre":"Peine","precio_cents":300,"cantidad":1}]', 'efectivo')::text);
select pg_temp.comprobar('ni una tarjeta ajena en un cobro propio', pg_temp.falla($$select pg_temp.paga('C', '{ajena}', 100)$$) = 'tarjeta_no_encontrada');
select pg_temp.soy('duena');
select pg_temp.comprobar('ni colando un cobro ajeno entre los propios', pg_temp.falla($$select pg_temp.paga('C', '{suelta,ajena}', 100)$$) in ('otro_negocio', 'cobro_no_encontrado'));
select pg_temp.comprobar('nadie lee la caja por dentro', pg_temp.falla($$select * from public.cobrado_en_sesion(gen_random_uuid())$$) like '%permission denied%');

-- 6. Anular. Lo gastado vuelve a la tarjeta, y la que se vendio se queda sin saldo.
select pg_temp.comprobar('vuelve lo que pago', public.anular_cobro(pg_temp.v('corte1')::uuid, 'era de otra persona')->>'ok' = 'true' and pg_temp.saldo('A') = 1700);
select pg_temp.comprobar('una vez', public.anular_cobro(pg_temp.v('corte1')::uuid, 'otra vez')->>'error' = 'cobro_no_encontrado' and pg_temp.saldo('A') = 1700);
select pg_temp.comprobar('de un ticket de tres, solo lo de esa', public.anular_cobro(pg_temp.v('barba2')::uuid, 'no se la hizo')->>'ok' = 'true' and pg_temp.saldo('A') = 3000);
select pg_temp.comprobar('y la caja sigue igual: ni entro ni sale', pg_temp.caja('efectivo_cents') = 7000 + 1700 and pg_temp.caja('regalo_cents') = 9700 - 1700 - 1300);
select pg_temp.comprobar('a un cobro anulado no se le aplica nada', pg_temp.falla($$select pg_temp.paga('A', '{corte1}', 100)$$) = 'cobro_no_encontrado');
select pg_temp.comprobar('su venta no se puede anular si ya se ha usado', pg_temp.falla(format('select public.anular_venta(%L, ''la devuelve'')', pg_temp.venta_de('A'))) = 'tarjeta_regalo_ya_usada');
reset role;
select pg_temp.comprobar('y no ha quedado nada a medias', pg_temp.saldo('A') = 3000 and (select estado from public.cobros where id = pg_temp.venta_de('A')) = 'completado');
set local role authenticated;
select pg_temp.vende('D', 3000, 'efectivo');
select pg_temp.comprobar('sin usar, si: se queda a cero', public.anular_venta(pg_temp.venta_de('D'), 'se equivoco')->>'ok' = 'true' and pg_temp.saldo('D') = 0);
select pg_temp.comprobar('y ya no paga nada', pg_temp.falla($$select pg_temp.paga('D', '{suelta}', 100)$$) = 'saldo_insuficiente');
select pg_temp.vende('E', 2000, 'efectivo');
select pg_temp.comprobar('paga una parte, y pedirle mas para el mismo cobro no la vuelve a gastar', pg_temp.paga('E', '{suelta}', 1000) = 1000 and pg_temp.paga('E', '{suelta}', 1700) = 1000 and pg_temp.saldo('E') = 1000);
select pg_temp.comprobar('usada, su venta tampoco se anula', pg_temp.falla(format('select public.anular_venta(%L, ''la devuelve'')', pg_temp.venta_de('E'))) = 'tarjeta_regalo_ya_usada');
select pg_temp.comprobar('al anular lo que pago, su venta ya se puede anular', public.anular_cobro(pg_temp.v('suelta')::uuid, 'no vino')->>'ok' = 'true' and pg_temp.saldo('E') = 2000
  and public.anular_venta(pg_temp.venta_de('E'), 'la devuelve')->>'ok' = 'true' and pg_temp.saldo('E') = 0);
select pg_temp.comprobar('nada de eso ha movido el cajon', pg_temp.caja('efectivo_cents') = 7000);

-- 7. Cerrar. 100 de cambio y 70 en efectivo: la caja cuadra, y todas las formas de pago suman la venta.
select pg_temp.pon('cierre', public.cerrar_caja(17000)::text);
select pg_temp.comprobar('la caja cuadra', (pg_temp.v('cierre')::jsonb->>'descuadre_cents')::int = 0);
select pg_temp.comprobar('con cada cosa en su sitio', pg_temp.v('cierre')::jsonb @> '{"teorico_datafono_cents":3200,"teorico_bizum_cents":4300,"teorico_online_cents":500,"teorico_regalo_cents":6700,"teorico_propinas_cents":300}');
select pg_temp.pon('z', (public.informe_z((pg_temp.v('cierre')::jsonb->>'sesion_id')::uuid)->'totales')::text);
select pg_temp.comprobar('el informe dice lo mismo', pg_temp.v('z')::jsonb @> '{"efectivo_cents":7000,"datafono_cents":3200,"bizum_cents":4300,"online_cents":500,"regalo_cents":6700,"propinas_cents":300}');
select pg_temp.comprobar('y las formas de pago suman lo vendido', (select (z->>'efectivo_cents')::int + (z->>'datafono_cents')::int + (z->>'bizum_cents')::int + (z->>'online_cents')::int + (z->>'regalo_cents')::int = (z->>'total_cents')::int
  from (select pg_temp.v('z')::jsonb as z) q));
reset role;
select pg_temp.comprobar('queda guardado en el cierre', (select teorico_regalo_cents from public.sesiones_caja where id = (pg_temp.v('cierre')::jsonb->>'sesion_id')::uuid) = 6700);
select pg_temp.comprobar('el saldo de cada tarjeta es la suma de sus movimientos', not exists (
  select 1 from public.tarjetas_regalo g where g.negocio_id = pg_temp.v('n')
     and g.saldo_actual_cents <> (select sum(m.importe_cents) from public.tarjetas_regalo_movimientos m where m.tarjeta_id = g.id)));
select pg_temp.comprobar('sin sesion iniciada no se paga con nada', not has_function_privilege('anon', 'public.pagar_con_tarjeta_regalo(uuid, uuid[], integer)', 'execute'));

select 'TODO BIEN';
rollback;
