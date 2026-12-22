-- Prueba del club de fichas (20261222200000), de punta a punta y con los permisos de verdad.
--
-- Solo sobre la copia restaurada, nunca sobre produccion:
--   CONSERVAR_CONTENEDOR=1 node scripts/restaurar-bd-prueba.mjs
--   podman exec -i mecha-restauracion-prueba psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 \
--     < supabase/tests/club_de_fichas.sql
-- Todo va en una transaccion que se deshace. Si algo no cuadra, para con el texto de lo que esperaba.
-- El disparador que da las fichas va aplazado al final de la transaccion: aqui se adelanta a mano.

begin;
set local client_min_messages = notice;

create function pg_temp.comprobar(p_que text, p_ok boolean) returns void language plpgsql as $$
begin
  if p_ok is not true then raise exception 'FALLA: %', p_que; end if;
  raise notice 'ok  %', p_que;
end $$;

create function pg_temp.soy(p_id uuid, p_email text default null) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', case when p_id is null then '' else
    json_build_object('sub', p_id, 'role', 'authenticated', 'email', p_email)::text end, true);
  perform set_config('request.jwt.claim.sub', coalesce(p_id::text, ''), true);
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
create function pg_temp.saldo(p text) returns integer language sql volatile security definer as $$
  select s.saldo from public.club_socios s where s.cliente_id = (select valor from t where clave = p)::uuid $$;

-- 1. Dos negocios y un empleado. Uno tendra club; el otro no.
do $$
declare
  a uuid := gen_random_uuid(); e uuid := gen_random_uuid(); c uuid := gen_random_uuid(); na text; nc text;
  x uuid;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
    (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'club-duena@prueba.invalid', '{"salon":"Club Prueba","nombre":"Ana"}', now(), now()),
    (c, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'club-otro@prueba.invalid', '{"salon":"Sin Club Prueba","nombre":"Otro"}', now(), now());
  insert into auth.users (id, instance_id, aud, role, email, invited_at, raw_user_meta_data, created_at, updated_at) values
    (e, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'club-empleado@prueba.invalid', now(), '{}', now(), now());
  select negocio_id into na from public.profiles where id = a;
  select negocio_id into nc from public.profiles where id = c;
  insert into public.profiles (id, email, nombre, role, negocio_id, plan, suscripcion_estado, trial_ends_at)
  values (e, 'club-empleado@prueba.invalid', 'Emi', 'employee', na, 'estudio', 'prueba', now() + interval '30 days')
  on conflict (id) do update set role = 'employee', negocio_id = excluded.negocio_id;
  insert into t values ('a', a), ('e', e), ('c', c), ('na', na), ('nc', nc);

  insert into public.negocio_portal (negocio_id, slug, nombre_publico, portal_activo, captcha_activo, color_acento)
  values (na, 'club-prueba', 'Club Prueba', true, false, '#111111')
  on conflict (negocio_id) do update set slug = excluded.slug, nombre_publico = excluded.nombre_publico, portal_activo = true, captcha_activo = false;
  insert into public.servicios (negocio_id, nombre, precio, duracion_activa_min, activo, reservable_online) values (na, 'Corte', 15, 30, true, true) returning id into x;
  insert into t values ('corte', x);
  insert into public.profesionales (negocio_id, nombre, color, activo) values (na, 'Dani', '#111111', true) returning id into x;
  insert into t values ('prof', x);
  insert into public.horarios_profesional (profesional_id, dia_semana, hora_inicio, hora_fin)
    select x, d, '09:00', '21:00' from generate_series(0, 6) d;
  insert into public.productos (negocio_id, nombre, precio_cents) values (na, 'Sobre de cartas', 1000) returning id into x;
  insert into t values ('producto', x);
  insert into public.inventario (negocio_id, producto_id, unidades) values (na, x, 20)
    on conflict (negocio_id, producto_id) do update set unidades = 20;

  insert into public.clientes (negocio_id, nombre, telefono) values (na, 'Lucas Prueba', '600100001') returning id into x; insert into t values ('lucas', x);
  insert into public.clientes (negocio_id, nombre, telefono, fecha_nacimiento) values (na, 'Nico Menor', '600100002', current_date - interval '15 years') returning id into x; insert into t values ('nico', x);
  insert into public.clientes (negocio_id, nombre, telefono, fecha_nacimiento) values (na, 'Marta Cumple', '600100003', '1900-05-04') returning id into x; insert into t values ('marta', x);
  insert into public.clientes (negocio_id, nombre, telefono) values (na, 'Lucas Repetido', '600 100 001 ') returning id into x; insert into t values ('lucas2', x);
  insert into public.clientes (negocio_id, nombre, telefono) values (nc, 'De Otro', '600100009') returning id into x; insert into t values ('ajeno', x);
end $$;

-- Cobrar como lo hace la caja, y que el disparador aplazado corra ya.
create function pg_temp.cobrar(p_cliente text, p_lineas jsonb, p_propina integer default 0, p_descuento integer default 0) returns uuid language plpgsql as $$
declare v uuid;
begin
  v := public.crear_cobro_walkin(p_lineas, 'efectivo', p_propina, p_descuento, null, nullif((select valor from t where clave = p_cliente), '')::uuid);
  set constraints all immediate;
  set constraints all deferred;
  return v;
end $$;

-- 2. Sin club no cambia nada para nadie.
set local role authenticated;
select pg_temp.soy(pg_temp.v('a')::uuid);
select pg_temp.comprobar('sin club, no hay panel', public.club_panel() is null);
select pg_temp.comprobar('sin club, la ficha no dice nada', public.club_de_cliente(pg_temp.v('lucas')::uuid) is null);
select pg_temp.comprobar('sin club, se cobra igual', pg_temp.cobrar('lucas', '[{"nombre":"Corte","precio_cents":1500,"cantidad":1,"tipo":"servicio"}]') is not null);
select pg_temp.comprobar('nadie se lo puede encender solo', pg_temp.falla(format('select public.staff_club(%L, true)', pg_temp.v('na'))) = 'solo_staff');
select pg_temp.comprobar('ni tocar las tablas', pg_temp.falla('select count(*) from public.club_ajustes') like '%permission denied%');
select pg_temp.comprobar('ni llamar a las piezas de dentro', pg_temp.falla(format('select public.club_mover(%L, 100, ''ajuste'')', gen_random_uuid())) like '%permission denied%');
reset role;
select pg_temp.comprobar('y no se ha creado a nadie', not exists (select 1 from public.club_socios where negocio_id = pg_temp.v('na')));
set local role anon;
select pg_temp.soy(null);
select pg_temp.comprobar('sin club, la pagina no existe', public.club_publico('club-prueba') is null);
select pg_temp.comprobar('una llave inventada no abre nada', public.club_entrar(repeat('a', 36))->>'error' = 'llave');
select pg_temp.comprobar('ni una mal escrita', public.club_entrar('x'' or true --')->>'error' = 'llave');
select pg_temp.comprobar('anon no llega a lo del negocio', pg_temp.falla('select public.club_panel()') like '%permission denied%');
reset role;

-- 3. El staff lo enciende y la duena lo prepara.
insert into public.staff (email) values ('club-staff@prueba.invalid') on conflict do nothing;
set local role authenticated;
select pg_temp.soy(gen_random_uuid(), 'club-staff@prueba.invalid');
select pg_temp.comprobar('el staff lo enciende', (select (x->>'activo')::boolean and not (x->>'abierto')::boolean
  from jsonb_array_elements(public.staff_club(pg_temp.v('na'), true)) x where x->>'negocio_id' = pg_temp.v('na')));
select pg_temp.comprobar('a un negocio que no existe, no', public.staff_club('no_existe_este', true)->>'error' = 'negocio');

select pg_temp.soy(pg_temp.v('e')::uuid);
select pg_temp.comprobar('un empleado ve el panel', public.club_panel() is not null);
select pg_temp.comprobar('pero no lo cambia', pg_temp.falla('select public.club_guardar_ajustes(''{"por_euro": 99}'')') <> 'no ha fallado');
select pg_temp.comprobar('ni crea premios', pg_temp.falla('select public.club_guardar_premio(''{"nombre":"X","fichas":1}'')') <> 'no ha fallado');

select pg_temp.soy(pg_temp.v('a')::uuid);
select pg_temp.comprobar('la duena no puede apagarlo ni encenderlo por esta via', public.club_guardar_ajustes('{"activo": false, "por_euro": 10, "negocio_id": "otro"}')->'ajustes'->>'por_euro' = '10');
select pg_temp.comprobar('un valor fuera de rango no entra', pg_temp.falla('select public.club_guardar_ajustes(''{"por_euro": 5000}'')') <> 'no ha fallado');
select pg_temp.comprobar('no hay sobres sin cartas que meter', public.club_guardar_ajustes('{"sobres": true}')->>'error' = 'sin_cartas');
do $$
declare v jsonb;
begin
  perform public.club_guardar_premio('{"nombre":"Bebida fria","fichas":100,"al_mes":100,"por_persona":4,"coste_cents":50,"tipo":"otro"}');
  perform public.club_guardar_premio('{"nombre":"2 euros menos","fichas":300,"al_mes":2,"por_persona":2,"coste_cents":200,"tipo":"descuento","importe_cents":200}');
  perform public.club_guardar_premio(jsonb_build_object('nombre', 'Corte gratis', 'fichas', 1500, 'al_mes', 10, 'por_persona', 1, 'coste_cents', 1500, 'tipo', 'servicio', 'servicio_id', pg_temp.v('corte')));
  v := public.club_guardar_premio(jsonb_build_object('nombre', 'Sobre de cartas', 'fichas', 600, 'al_mes', 30, 'por_persona', 2, 'coste_cents', 350, 'tipo', 'producto', 'producto_id', pg_temp.v('producto')));
  perform pg_temp.comprobar('cuatro premios en orden', jsonb_array_length(v->'premios') = 4 and v->'premios'->0->>'nombre' = 'Bebida fria');
  insert into t select 'p_' || split_part(lower(x->>'nombre'), ' ', 1), x->>'id' from jsonb_array_elements(v->'premios') x;
  perform pg_temp.comprobar('un descuento sin importe no vale', public.club_guardar_premio('{"nombre":"X","fichas":10,"tipo":"descuento"}')->>'error' = 'importe');
  perform pg_temp.comprobar('ni el servicio de otro', public.club_guardar_premio(jsonb_build_object('nombre', 'X', 'fichas', 10, 'tipo', 'servicio', 'servicio_id', gen_random_uuid()))->>'error' = 'servicio');
  perform pg_temp.comprobar('cambiar uno no crea otro', jsonb_array_length(public.club_guardar_premio(jsonb_build_object('id', pg_temp.v('p_bebida'), 'detalle', 'De la nevera'))->'premios') = 4);
end $$;
select pg_temp.soy(pg_temp.v('c')::uuid);
select pg_temp.comprobar('otro negocio no toca sus premios', public.club_guardar_premio(jsonb_build_object('id', pg_temp.v('p_bebida'), 'nombre', 'Robado'))->>'error' = 'club');
select pg_temp.comprobar('ni ve a su gente', pg_temp.falla(format('select public.club_de_cliente(%L)', pg_temp.v('lucas'))) <> 'no ha fallado');

-- 4. Cada cobro da sus fichas.
select pg_temp.soy(pg_temp.v('a')::uuid);
select pg_temp.pon('cobro1', pg_temp.cobrar('lucas', '[{"nombre":"Corte","precio_cents":1500,"cantidad":1,"tipo":"servicio"}]')::text);
select pg_temp.comprobar('15 euros son 150 fichas', pg_temp.saldo('lucas') = 150);
select pg_temp.comprobar('la caja sabe cuantas ha dado', (public.club_de_cobro(pg_temp.v('cobro1')::uuid)->>'dadas')::int = 150);
select pg_temp.cobrar('lucas', jsonb_build_array(jsonb_build_object('nombre', 'Sobre', 'precio_cents', 1000, 'cantidad', 2, 'tipo', 'producto', 'ref_id', pg_temp.v('producto')))) is not null;
select pg_temp.comprobar('20 euros del puesto son 100', pg_temp.saldo('lucas') = 250);
select pg_temp.cobrar('lucas', '[{"nombre":"Corte","precio_cents":1500,"cantidad":1,"tipo":"servicio"}]', 500, 500) is not null;
select pg_temp.comprobar('la propina no cuenta y el descuento se resta', pg_temp.saldo('lucas') = 350);
select pg_temp.comprobar('sin cliente apuntado no pasa nada', pg_temp.cobrar('nadie', '[{"nombre":"Corte","precio_cents":1500,"cantidad":1,"tipo":"servicio"}]') is not null);
select pg_temp.pon('cobro_malo', pg_temp.cobrar('lucas', '[{"nombre":"Corte","precio_cents":1500,"cantidad":1,"tipo":"servicio"}]')::text);
select pg_temp.comprobar('antes de anular', pg_temp.saldo('lucas') = 500);
select public.anular_venta(pg_temp.v('cobro_malo')::uuid, 'prueba') is not null;
set constraints all immediate; set constraints all deferred;
select pg_temp.comprobar('al anular se quitan', pg_temp.saldo('lucas') = 350);
select public.vender_tarjeta_regalo(pg_temp.v('lucas')::uuid, 5000, 'efectivo', 'REGALO50') is not null;
set constraints all immediate; set constraints all deferred;
select pg_temp.comprobar('comprar una tarjeta regalo no da fichas', pg_temp.saldo('lucas') = 350);

-- Una cita reservada en la web da un poco mas. Una de mostrador, no.
reset role;
do $$
declare x uuid; ini timestamptz := date_trunc('hour', now()) + interval '3 days';
begin
  insert into public.citas (negocio_id, cliente_id, servicio_id, profesional_id, inicio, fin, fin_activa, estado, canal)
  values (pg_temp.v('na'), pg_temp.v('marta')::uuid, pg_temp.v('corte')::uuid, pg_temp.v('prof')::uuid, ini, ini + interval '30 min', ini + interval '30 min', 'confirmada', 'web') returning id into x;
  insert into t values ('cita_web', x);
  insert into public.citas (negocio_id, cliente_id, servicio_id, profesional_id, inicio, fin, fin_activa, estado, canal)
  values (pg_temp.v('na'), pg_temp.v('marta')::uuid, pg_temp.v('corte')::uuid, pg_temp.v('prof')::uuid, ini + interval '1 day', ini + interval '1 day 30 min', ini + interval '1 day 30 min', 'confirmada', 'manual') returning id into x;
  insert into t values ('cita_manual', x);
end $$;
set local role authenticated;
select public.crear_cobro_desde_cita(pg_temp.v('cita_web')::uuid, 'efectivo') is not null;
set constraints all immediate; set constraints all deferred;
select pg_temp.comprobar('reservar en la web da 20 mas', pg_temp.saldo('marta') = 170);

-- 5. Entrar con la llave.
select pg_temp.pon('llave', public.club_de_cliente(pg_temp.v('lucas')::uuid)->>'llave');
select pg_temp.pon('llave_marta', public.club_de_cliente(pg_temp.v('marta')::uuid)->>'llave');
select pg_temp.pon('llave_nico', public.club_de_cliente(pg_temp.v('nico')::uuid)->>'llave');
select pg_temp.pon('llave_lucas2', public.club_de_cliente(pg_temp.v('lucas2')::uuid)->>'llave');
select pg_temp.pon('codigo_lucas', public.club_de_cliente(pg_temp.v('lucas')::uuid)->>'codigo');
select pg_temp.comprobar('la fecha de la ficha solo dice que no', public.club_de_cliente(pg_temp.v('nico')::uuid)->>'mayor_edad' = 'false'
  and public.club_de_cliente(pg_temp.v('marta')::uuid)->>'mayor_edad' is null);
set local role anon;
select pg_temp.soy(null);
select pg_temp.comprobar('con el club cerrado no se entra', public.club_entrar(pg_temp.v('llave'))->>'error' = 'llave');
select pg_temp.comprobar('la pagina dice que aun no esta', (public.club_publico('club-prueba')->>'abierto')::boolean is false and public.club_publico('club-prueba')->'premios' = '[]'::jsonb);
reset role;
set local role authenticated;
select pg_temp.soy(pg_temp.v('a')::uuid);
select public.club_guardar_ajustes('{"abierto": true}') is not null;
set local role anon;
select pg_temp.soy(null);
do $$
declare v jsonb;
begin
  v := public.club_entrar(pg_temp.v('llave'));
  perform pg_temp.comprobar('entra y le dan la bienvenida', (v->>'saldo')::int = 400 and (v->>'bienvenida')::int = 50 and v->>'persona' = 'Lucas');
  perform pg_temp.comprobar('una sola vez', (public.club_entrar(pg_temp.v('llave'))->>'saldo')::int = 400);
  perform pg_temp.comprobar('ve el mostrador con lo que queda', v->'premios'->0->>'quedan' = '100' and v->'premios'->0->>'detalle' = 'De la nevera');
  perform pg_temp.comprobar('no ve lo que cuesta al negocio', v::text not like '%coste%' and v::text not like '%' || pg_temp.v('na') || '%');
  perform pg_temp.comprobar('ni un telefono', v::text not like '%600100001%');
  perform pg_temp.comprobar('sin mesa mientras este cerrada', v->'mesa' = 'null'::jsonb and v->>'sin_mesa' is null);
  perform pg_temp.comprobar('la misma persona con otra ficha no cobra otra bienvenida', (public.club_entrar(pg_temp.v('llave_lucas2'))->>'bienvenida')::int = 0);
  perform pg_temp.comprobar('la pagina abierta ensena el mostrador y no nombra la mesa', jsonb_array_length(public.club_publico('CLUB-prueba')->'premios') = 4 and public.club_publico('club-prueba')::text not like '%mesa%');
end $$;

-- 6. Cambiar fichas por premios.
do $$
declare v jsonb; w jsonb;
begin
  v := public.club_canjear(pg_temp.v('llave'), pg_temp.v('p_2')::uuid, 'canje-0001');
  perform pg_temp.comprobar('coge los 2 euros', (v->>'saldo')::int = 100 and length(v->'vale'->>'codigo') = 4);
  w := public.club_canjear(pg_temp.v('llave'), pg_temp.v('p_2')::uuid, 'canje-0001');
  perform pg_temp.comprobar('repetir la llamada no cobra dos veces', w->'vale'->>'id' = v->'vale'->>'id' and (w->>'saldo')::int = 100);
  perform pg_temp.pon('vale2', v->'vale'->>'id'); perform pg_temp.pon('vale2_codigo', v->'vale'->>'codigo');
  perform pg_temp.comprobar('sin fichas no hay premio', public.club_canjear(pg_temp.v('llave'), pg_temp.v('p_corte')::uuid, 'canje-0002')->>'error' = 'saldo');
  perform pg_temp.comprobar('un premio que no existe', public.club_canjear(pg_temp.v('llave'), gen_random_uuid(), 'canje-0003')->>'error' = 'premio');
  perform pg_temp.comprobar('el vale sale en su pagina', public.club_entrar(pg_temp.v('llave'))->'vales'->0->>'codigo' = pg_temp.v('vale2_codigo'));
end $$;
reset role;
select public.club_mover((select id from public.club_socios where cliente_id = pg_temp.v('lucas')::uuid), 1500, 'ajuste', null, 'prueba') is not null;
select public.club_mover((select id from public.club_socios where cliente_id = pg_temp.v('marta')::uuid), 1500, 'ajuste', null, 'prueba') is not null;
set local role anon;
select pg_temp.comprobar('la segunda y ultima del mes', public.club_canjear(pg_temp.v('llave'), pg_temp.v('p_2')::uuid, 'canje-0004')->'vale' is not null);
select pg_temp.comprobar('dos veces al mes y ya', public.club_canjear(pg_temp.v('llave'), pg_temp.v('p_2')::uuid, 'canje-0005')->>'error' = 'por_persona');
select pg_temp.comprobar('y para los demas se ha acabado', public.club_canjear(pg_temp.v('llave_marta'), pg_temp.v('p_2')::uuid, 'canje-0006')->>'error' = 'agotado');
select pg_temp.comprobar('coge un sobre de cartas', public.club_canjear(pg_temp.v('llave'), pg_temp.v('p_sobre')::uuid, 'canje-0007')->'vale' is not null);

-- 7. El local da el vale.
reset role;
set local role authenticated;
select pg_temp.soy(pg_temp.v('c')::uuid);
select pg_temp.comprobar('otro negocio no lo puede dar', pg_temp.falla(format('select public.club_dar_vale(%L)', pg_temp.v('vale2'))) <> 'no ha fallado');
select pg_temp.comprobar('ni lo ve', public.club_vales_por_dar(pg_temp.v('vale2_codigo')) = '[]'::jsonb);
select pg_temp.soy(pg_temp.v('e')::uuid);
select pg_temp.comprobar('un empleado lo encuentra por el codigo', public.club_vales_por_dar(lower(pg_temp.v('vale2_codigo')))->0->>'cliente' = 'Lucas Prueba');
select pg_temp.comprobar('y sabe lo que descuenta', (public.club_vales_por_dar(pg_temp.v('vale2_codigo'))->0->>'valor_cents')::int = 200);
select pg_temp.comprobar('pero no lo anula', pg_temp.falla(format('select public.club_anular_vale(%L)', pg_temp.v('vale2'))) <> 'no ha fallado');
do $$
declare v_cobro uuid; v_sobre uuid;
begin
  v_cobro := public.club_cobrar_con_vale(pg_temp.v('vale2')::uuid, 'efectivo', 200, 0, null, '[{"nombre":"Corte","precio_cents":1500,"cantidad":1,"tipo":"servicio"}]');
  perform pg_temp.pon('cobro_vale', v_cobro::text);
  perform pg_temp.pon('antes', pg_temp.saldo('lucas')::text);
  set constraints all immediate; set constraints all deferred;
  perform pg_temp.comprobar('con el vale paga 13 y gana 130', pg_temp.saldo('lucas') = pg_temp.v('antes')::int + 130);
  perform pg_temp.comprobar('el vale no vale dos veces', public.club_dar_vale(pg_temp.v('vale2')::uuid)->>'error' = 'usado');
  perform pg_temp.comprobar('ni en otro cobro', pg_temp.falla(format('select public.club_cobrar_con_vale(%L, ''efectivo'', 200, 0, null, ''[{"nombre":"Corte","precio_cents":1500,"cantidad":1}]'')', pg_temp.v('vale2'))) = 'vale_no_valido');
  select (x->>'id')::uuid into v_sobre from jsonb_array_elements(public.club_vales_por_dar()) x where x->>'nombre' = 'Sobre de cartas';
  perform pg_temp.comprobar('dar el sobre lo descuenta de la estanteria', public.club_dar_vale(v_sobre)->>'ok' = 'true');
end $$;
select pg_temp.soy(pg_temp.v('a')::uuid);
select pg_temp.comprobar('el vale de uno no paga la cita de otro', pg_temp.falla(format('select public.club_cobrar_con_vale((select (x->>''id'')::uuid from jsonb_array_elements(public.club_vales_por_dar()) x limit 1), ''efectivo'', 200, 0, %L)', pg_temp.v('cita_manual'))) = 'vale_de_otra_persona');
select public.anular_venta(pg_temp.v('cobro_vale')::uuid, 'prueba') is not null;
set constraints all immediate; set constraints all deferred;
select pg_temp.comprobar('si se anula el cobro, el vale vuelve a valer', jsonb_array_length(public.club_vales_por_dar(pg_temp.v('vale2_codigo'))) = 1);
select pg_temp.pon('antes', pg_temp.saldo('lucas')::text);
select pg_temp.comprobar('la gestora lo anula', public.club_anular_vale(pg_temp.v('vale2')::uuid)->>'ok' = 'true');
select pg_temp.comprobar('y vuelven sus 300', pg_temp.saldo('lucas') = pg_temp.v('antes')::int + 300);
reset role;
select pg_temp.comprobar('quedan 17 sobres en la estanteria', (select unidades = 17 from public.inventario where producto_id = pg_temp.v('producto')::uuid));

-- 8. La mesa. Primero, que las cuentas de la ruleta son las que se dicen: cada casilla devuelve 36 de cada 37.
select pg_temp.comprobar('las 49 casillas pagan lo mismo a la larga', (
  select count(*) = 49 and bool_and(suma = 36) from (
    select c.k, sum(public.club_ruleta_paga(c.k, n)) as suma
      from (select 'N' || i as k from generate_series(0, 36) i union all select 'D' || i from generate_series(1, 3) i union all select 'C' || i from generate_series(1, 3) i
            union all select unnest(array['rojo', 'negro', 'par', 'impar', 'bajo', 'alto'])) c
     cross join generate_series(0, 36) n group by c.k) q));
select pg_temp.comprobar('«mayor o menor» nunca paga de mas', (
  select bool_and(public.club_multiplicador(c, d) * (case d when 'mayor' then 13 - c else c - 1 end) / 13.0 <= 0.96)
    from generate_series(1, 13) c cross join unnest(array['mayor', 'menor']) d));
select pg_temp.comprobar('casillas que no existen', not public.club_casilla_vale('N37') and not public.club_casilla_vale('N05') and not public.club_casilla_vale('') and not public.club_casilla_vale('D4') and public.club_casilla_vale('N0') and public.club_casilla_vale('N36'));
do $$
declare n int[]; 
begin
  select array_agg(c) into n from (select count(*) c from (select public.club_azar(37) x from generate_series(1, 37000)) q group by x) r;
  perform pg_temp.comprobar('el azar reparte: los 37 salen y ninguno se dispara', array_length(n, 1) = 37 and (select max(x) < 1200 and min(x) > 800 from unnest(n) x));
end $$;
set local role anon;
select pg_temp.soy(null);
select pg_temp.comprobar('con la mesa cerrada no se juega', public.club_girar(pg_temp.v('llave'), '{"rojo": 5}', 'tirada-0001')->>'error' = 'sin_mesa');
reset role;
set local role authenticated;
select pg_temp.soy(pg_temp.v('e')::uuid);
select pg_temp.comprobar('un empleado confirma la edad', public.club_cambiar_socio(pg_temp.v('lucas')::uuid, '{"mayor_edad": true}')->>'mayor_edad' = 'true');
select pg_temp.comprobar('pero no regala fichas', public.club_cambiar_socio(pg_temp.v('lucas')::uuid, '{"fichas": 500, "nota": "porque si"}')->>'error' = 'solo_gestor');
select pg_temp.soy(pg_temp.v('a')::uuid);
select pg_temp.comprobar('la gestora si, con motivo', public.club_cambiar_socio(pg_temp.v('lucas')::uuid, '{"fichas": 500, "nota": ""}')->>'error' = 'motivo'
  and (public.club_cambiar_socio(pg_temp.v('lucas')::uuid, '{"fichas": 500, "nota": "Sorteo del directo"}')->>'saldo')::int = pg_temp.saldo('lucas'));
select pg_temp.comprobar('no puede quitar mas de lo que hay', public.club_cambiar_socio(pg_temp.v('nico')::uuid, '{"fichas": -500, "nota": "error"}')->>'error' = 'saldo');
select public.club_cambiar_socio(pg_temp.v('lucas')::uuid, '{"de_la_casa": true}') is not null;
set local role anon;
select pg_temp.soy(null);
select pg_temp.comprobar('los de la casa la prueban aunque este cerrada', (public.club_entrar(pg_temp.v('llave'))->'mesa'->>'en_pruebas')::boolean);
do $$
declare
  k text := pg_temp.v('llave'); antes int := (public.club_entrar(k)->>'saldo')::int; v jsonb; w jsonb;
begin
  perform pg_temp.comprobar('de 5 en 5', public.club_girar(k, '{"rojo": 7}', 'tirada-0002')->>'error' = 'apuesta');
  perform pg_temp.comprobar('nada de negativos', public.club_girar(k, '{"rojo": -50}', 'tirada-0002')->>'error' = 'apuesta');
  perform pg_temp.comprobar('ni casillas raras', public.club_girar(k, '{"N37": 5}', 'tirada-0002')->>'error' = 'apuesta');
  perform pg_temp.comprobar('ni una lista', public.club_girar(k, '[5]', 'tirada-0002')->>'error' = 'apuesta');
  perform pg_temp.comprobar('ni vacia', public.club_girar(k, '{}', 'tirada-0002')->>'error' = 'apuesta');
  perform pg_temp.comprobar('tope por numero', public.club_girar(k, '{"N7": 25}', 'tirada-0002')->>'error' = 'tope_numero');
  perform pg_temp.comprobar('tope por tirada', public.club_girar(k, '{"rojo": 60, "negro": 60}', 'tirada-0002')->>'error' = 'tope_tirada');
  perform pg_temp.comprobar('nada de eso ha movido una ficha', (public.club_entrar(k)->>'saldo')::int = antes);
  v := public.club_girar(k, '{"rojo": 50, "N7": 20}', 'tirada-0003');
  perform pg_temp.comprobar('gira y las cuentas salen', (v->>'saldo')::int = antes - 70 + (v->>'premio')::int and (v->>'numero')::int between 0 and 36);
  w := public.club_girar(k, '{"rojo": 50, "N7": 20}', 'tirada-0003');
  perform pg_temp.comprobar('si se corta la red y se repite, sale lo mismo', w->>'numero' = v->>'numero' and w->>'saldo' = v->>'saldo');
  perform pg_temp.comprobar('el numero queda en la pantalla de la mesa', public.club_entrar(k)->'mesa'->'ultimos'->>0 = v->>'numero');
end $$;
do $$
declare k text := pg_temp.v('llave'); v jsonb; w jsonb; i int; vueltas int := 0; cobradas int := 0;
begin
  v := public.club_jugar_carta(k, 'ver', null, 'carta-ver-1');
  perform pg_temp.comprobar('la primera carta deja elegir', (v->>'carta')::int between 3 and 11);
  perform pg_temp.comprobar('no se cobra sin haber jugado', public.club_jugar_carta(k, 'plantar', null, 'carta-0000')->>'error' = 'nada_que_cobrar');
  -- Abierto en dos moviles: si lo que ensena la pantalla ya no es lo que hay en la mesa, no se juega.
  w := public.club_jugar_carta(k, 'mayor', 10, 'dos-moviles-1', (v->>'carta')::int + 1);
  perform pg_temp.comprobar('con otra carta en la pantalla no se juega, y se dice cual hay', w->>'error' = 'cambio' and w->>'carta' = v->>'carta' and w->>'saldo' = v->>'saldo');
  perform pg_temp.comprobar('ni con otro bote', public.club_jugar_carta(k, 'mayor', 10, 'dos-moviles-2', (v->>'carta')::int, 50)->>'error' = 'cambio');
  w := public.club_jugar_carta(k, 'mayor', 10, 'dos-moviles-3', (v->>'carta')::int);
  perform pg_temp.comprobar('con la que hay, si', not (w ? 'error') and w->>'antes' = v->>'carta');
  perform pg_temp.comprobar('y repetir esa misma jugada contesta lo mismo aunque la carta ya sea otra',
    public.club_jugar_carta(k, 'mayor', 10, 'dos-moviles-3', (v->>'carta')::int) @> jsonb_build_object('antes', w->'antes', 'carta', w->'carta', 'saldo', w->'saldo'));
  for i in 1..60 loop
    v := public.club_jugar_carta(k, 'ver', null, 'carta-ver-1');
    v := public.club_jugar_carta(k, case when (v->>'carta')::int <= 7 then 'mayor' else 'menor' end, 10, 'carta-' || lpad(i::text, 4, '0'));
    exit when v ? 'error';
    vueltas := vueltas + 1;
    if v->>'bote' is not null and (v->>'racha')::int >= 2 then
      v := public.club_jugar_carta(k, 'plantar', null, 'planta-' || lpad(i::text, 4, '0'));
      if (v->>'cobra')::int > 0 then cobradas := cobradas + 1; end if;
      perform pg_temp.comprobar('plantarse dos veces no cobra dos', public.club_jugar_carta(k, 'plantar', null, 'planta-' || lpad(i::text, 4, '0'))->>'saldo' = v->>'saldo');
    end if;
  end loop;
  perform pg_temp.comprobar('se juegan manos y alguna se cobra', vueltas >= 30 and cobradas >= 1);
end $$;
reset role;
select pg_temp.comprobar('despues de jugar, el saldo es la suma de los movimientos', not exists (
  select 1 from public.club_socios s where s.saldo <> (select coalesce(sum(m.fichas), 0) from public.club_movimientos m where m.socio_id = s.id)));

-- Tope del dia: quien ya ha ganado bastante, hasta manana.
insert into public.club_partidas (negocio_id, socio_id, juego, apuesta, premio, clave)
  select negocio_id, id, 'ruleta', 5, 5005, 'racha-buena' from public.club_socios where cliente_id = pg_temp.v('lucas')::uuid;
set local role anon;
select pg_temp.comprobar('al llegar al tope del dia se acaba la mesa', public.club_girar(pg_temp.v('llave'), '{"rojo": 5}', 'tirada-0009')->>'error' = 'tope_dia');
reset role;
set local role authenticated;
select pg_temp.soy(pg_temp.v('a')::uuid);
select pg_temp.comprobar('sin permiso del staff no puede abrir la mesa', public.club_guardar_ajustes('{"mesa": true}')->>'error' = 'mesa_sin_permiso');
select pg_temp.comprobar('ni darse el permiso', public.club_guardar_ajustes('{"mesa": true, "juegos": ["ruleta", "cartas"]}')->>'error' = 'mesa_sin_permiso'
  and public.club_panel()->'ajustes'->'juegos' = '[]'::jsonb and pg_temp.falla(format('select public.staff_club(%L, null, array[''ruleta''])', pg_temp.v('na'))) = 'solo_staff');
select pg_temp.soy(gen_random_uuid(), 'club-staff@prueba.invalid');
select pg_temp.comprobar('el staff deja abrir solo las cartas', (select x->'juegos' = '["cartas"]'::jsonb and not (x->>'mesa')::boolean
  from jsonb_array_elements(public.staff_club(pg_temp.v('na'), null, array['cartas'])) x where x->>'negocio_id' = pg_temp.v('na')));
select pg_temp.comprobar('un juego que no existe, no', public.staff_club(pg_temp.v('na'), null, array['dados'])->>'error' = 'juego');
select pg_temp.soy(pg_temp.v('a')::uuid);
select pg_temp.comprobar('ahora si la abre', (public.club_guardar_ajustes('{"mesa": true}')->'ajustes'->>'mesa')::boolean);
set local role anon;
select pg_temp.soy(null);
select pg_temp.comprobar('con la mesa abierta, sin confirmar la edad se le explica', public.club_entrar(pg_temp.v('llave_marta'))->>'sin_mesa' = 'sin_confirmar' and public.club_entrar(pg_temp.v('llave_marta'))->'mesa' = 'null'::jsonb);
do $$
declare v jsonb := public.club_entrar(pg_temp.v('llave_nico'));
begin
  perform pg_temp.comprobar('a un menor la mesa ni se le nombra', v->'mesa' = 'null'::jsonb and v->>'sin_mesa' is null);
  perform pg_temp.comprobar('y no puede tirar', public.club_girar(pg_temp.v('llave_nico'), '{"rojo": 5}', 'tirada-0010')->>'error' = 'sin_mesa'
    and public.club_jugar_carta(pg_temp.v('llave_nico'), 'ver', null, 'carta-9999')->>'error' = 'sin_mesa');
end $$;
reset role;
update public.club_socios set mayor_edad = true where cliente_id = pg_temp.v('marta')::uuid;
set local role anon;
do $$
declare k text := pg_temp.v('llave_marta'); v jsonb := public.club_entrar(k);
begin
  perform pg_temp.comprobar('una clienta adulta solo tiene el juego permitido', v->'mesa'->'juegos' = '["cartas"]'::jsonb and not (v->'mesa'->>'en_pruebas')::boolean);
  perform pg_temp.comprobar('la ruleta no gira para ella', public.club_girar(k, '{"rojo": 5}', 'tirada-0011')->>'error' = 'sin_mesa');
  perform pg_temp.comprobar('las cartas si', public.club_jugar_carta(k, 'ver', null, 'carta-ver-2') ? 'carta');
  perform pg_temp.comprobar('los de la casa siguen teniendo los dos', public.club_entrar(pg_temp.v('llave'))->'mesa'->'juegos' = '["ruleta", "cartas"]'::jsonb);
end $$;
reset role;
set local role authenticated;
select pg_temp.soy(gen_random_uuid(), 'club-staff@prueba.invalid');
select pg_temp.comprobar('al quitar el ultimo juego, la mesa se cierra', (select not (x->>'mesa')::boolean
  from jsonb_array_elements(public.staff_club(pg_temp.v('na'), null, '{}')) x where x->>'negocio_id' = pg_temp.v('na')));
set local role anon;
select pg_temp.soy(null);
select pg_temp.comprobar('y a ella ya no se le nombra', public.club_entrar(pg_temp.v('llave_marta'))->'mesa' = 'null'::jsonb);
reset role;
-- Le pillo con una mano a medias: por la noche se le cobra con lo que llevaba.
select pg_temp.pon('antes_mano', pg_temp.saldo('marta')::text);
with p as (insert into public.club_partidas (negocio_id, socio_id, juego, apuesta, abierta, clave)
             select negocio_id, id, 'cartas', 10, true, 'mano-a-medias' from public.club_socios where cliente_id = pg_temp.v('marta')::uuid returning id, socio_id)
insert into public.club_manos (socio_id, carta, partida_id, bote, racha) select socio_id, 7, id, 34, 2 from p
on conflict (socio_id) do update set partida_id = excluded.partida_id, bote = excluded.bote, racha = excluded.racha;
select public.club_diario() is not null;
select pg_temp.comprobar('una mano a medias se cobra sola', pg_temp.saldo('marta') = pg_temp.v('antes_mano')::int + 34
  and not exists (select 1 from public.club_manos m join public.club_socios s on s.id = m.socio_id where s.cliente_id = pg_temp.v('marta')::uuid and m.partida_id is not null)
  and (select not abierta and premio = 34 from public.club_partidas where clave = 'mano-a-medias'));
select public.club_diario() is not null;
select pg_temp.comprobar('y una sola vez', pg_temp.saldo('marta') = pg_temp.v('antes_mano')::int + 34);
update public.club_socios set mayor_edad = null where cliente_id = pg_temp.v('marta')::uuid;

-- 9. Codigos de los directos.
reset role;
set local role authenticated;
select pg_temp.soy(pg_temp.v('a')::uuid);
select pg_temp.comprobar('crea un codigo', public.club_crear_codigo('directo 7', 25, 24, 1)->'codigos'->0->>'codigo' = 'DIRECTO7');
select pg_temp.comprobar('no lo repite', public.club_crear_codigo('DIRECTO7')->>'error' = 'repetido');
set local role anon;
select pg_temp.soy(null);
select pg_temp.comprobar('da sus 25', (public.club_usar_codigo(pg_temp.v('llave_marta'), ' directo7 ')->>'fichas')::int = 25);
select pg_temp.comprobar('una vez por persona, y se le dice cuantas eran', public.club_usar_codigo(pg_temp.v('llave_marta'), 'DIRECTO7') @> '{"error":"usado","fichas":25}');
select pg_temp.comprobar('y para una sola persona', public.club_usar_codigo(pg_temp.v('llave_nico'), 'DIRECTO7')->>'error' = 'agotado');
do $$
declare i int; v jsonb;
begin
  for i in 1..12 loop v := public.club_usar_codigo(pg_temp.v('llave_marta'), 'PRUEBA' || i); end loop;
  perform pg_temp.comprobar('no se puede ir probando codigos', v->>'error' = 'limite');
end $$;

-- 10. Un sobre por corte.
reset role;
set local role authenticated;
select pg_temp.soy(pg_temp.v('a')::uuid);
do $$
begin
  perform public.club_guardar_carta('{"nombre":"30 fichas","tipo":"fichas","fichas":30,"peso":50}');
  perform public.club_guardar_carta(jsonb_build_object('nombre', 'Bebida', 'tipo', 'premio', 'premio_id', pg_temp.v('p_bebida'), 'peso', 1000));
  perform public.club_guardar_carta('{"nombre":"La navaja","tipo":"coleccion","peso":500}');
  perform public.club_guardar_carta('{"nombre":"El sillon","tipo":"coleccion","peso":500}');
  perform pg_temp.comprobar('con cartas ya hay sobres', (public.club_guardar_ajustes(jsonb_build_object('sobres', true, 'coleccion_premio_id', pg_temp.v('p_bebida')))->'ajustes'->>'sobres')::boolean);
  perform pg_temp.comprobar('una carta de premio necesita premio', public.club_guardar_carta('{"nombre":"X","tipo":"premio"}')->>'error' = 'premio');
end $$;
select pg_temp.cobrar('marta', '[{"nombre":"Corte","precio_cents":1500,"cantidad":1,"tipo":"servicio"}]') is not null;
select pg_temp.cobrar('marta', jsonb_build_array(jsonb_build_object('nombre', 'Sobre', 'precio_cents', 1000, 'cantidad', 1, 'tipo', 'producto', 'ref_id', pg_temp.v('producto')))) is not null;
select pg_temp.comprobar('un sobre por el corte y ninguno por comprar', (public.club_de_cliente(pg_temp.v('marta')::uuid)->>'sobres')::int = 1);
select pg_temp.cobrar('marta', '[{"nombre":"Corte","precio_cents":1500,"cantidad":1,"tipo":"servicio"}]') is not null from generate_series(1, 2);
select pg_temp.comprobar('una visita que se cobra en tres veces da un sobre, no tres', (public.club_de_cliente(pg_temp.v('marta')::uuid)->>'sobres')::int = 1);
reset role;
insert into public.club_sobres (negocio_id, socio_id, creado_en, caduca_en)
  select s.negocio_id, s.id, now() - make_interval(days => d), now() + interval '30 days' from public.club_socios s, generate_series(1, 12) d where s.cliente_id = pg_temp.v('marta')::uuid;
set local role anon;
select pg_temp.soy(null);
do $$
declare k text := pg_temp.v('llave_marta'); s jsonb; v jsonb; w jsonb; n int := 0; maximo int := 0; completas int := 0; premios int;
begin
  s := public.club_entrar(k)->'sobres';
  perform pg_temp.comprobar('tiene 13 sobres', jsonb_array_length(s) = 13);
  for w in select * from jsonb_array_elements(s) loop
    v := public.club_abrir_sobre(k, (w->>'id')::uuid);
    n := n + 1;
    if jsonb_array_length(v->'cartas') <> 3 then raise exception 'FALLA: un sobre sin tres cartas: %', v; end if;
    select count(*) into premios from jsonb_array_elements(v->'cartas') c where c->>'tipo' = 'premio';
    maximo := greatest(maximo, premios);
    if (v->>'coleccion_completa')::boolean then completas := completas + 1; end if;
  end loop;
  perform pg_temp.comprobar('como mucho un premio por sobre', maximo = 1);
  perform pg_temp.comprobar('completar la coleccion da su premio', completas >= 1);
  perform pg_temp.comprobar('un sobre no se abre dos veces', (public.club_abrir_sobre(k, (s->0->>'id')::uuid)->>'repetido')::boolean);
  perform pg_temp.comprobar('ni con la llave de otro', public.club_abrir_sobre(pg_temp.v('llave'), (s->0->>'id')::uuid)->>'error' = 'sobre');
end $$;
reset role;
update public.club_premios set al_mes = 0 where id = pg_temp.v('p_bebida')::uuid;
select pg_temp.comprobar('con el tope del mes a cero, solo quedan las otras cartas', (select count(*) = 3 and bool_and(tipo <> 'premio') from public.club_cartas_en_juego(pg_temp.v('na'), true)));
update public.club_premios set al_mes = 100 where id = pg_temp.v('p_bebida')::uuid;
select pg_temp.comprobar('con el premio puesto, su carta puede salir', exists (select 1 from public.club_cartas_en_juego(pg_temp.v('na'), true) where tipo = 'premio'));
update public.club_premios set activo = false where id = pg_temp.v('p_bebida')::uuid;
select pg_temp.comprobar('retirado, no sale', not exists (select 1 from public.club_cartas_en_juego(pg_temp.v('na'), true) where tipo = 'premio'));
update public.club_premios set activo = true where id = pg_temp.v('p_bebida')::uuid;

-- Lo que toca en un sobre gasta del tope del mes, pero no le quita a nadie sus canjes.
select pg_temp.comprobar('a Marta le han tocado bebidas', (select u.dados > 0 and u.mios = 0
  from public.club_premio_uso(pg_temp.v('p_bebida')::uuid, (select id from public.club_socios where cliente_id = pg_temp.v('marta')::uuid)) u));
select pg_temp.comprobar('y sigue teniendo las suyas', (select (x->>'llevas')::int = 0 from jsonb_array_elements(public.club_entrar(pg_temp.v('llave_marta'))->'premios') x where x->>'id' = pg_temp.v('p_bebida')));

-- Una visita de tres servicios son tres cobros: cada ficha se cuenta en el suyo.
do $$
declare ini timestamptz := date_trunc('hour', now()) + interval '9 days'; g uuid := gen_random_uuid(); x uuid; i int;
begin
  insert into public.clientes (negocio_id, nombre, telefono) values (pg_temp.v('na'), 'Vera Visita', '600100030') returning id into x;
  insert into t values ('vera', x);
  for i in 1..3 loop
    insert into public.citas (negocio_id, cliente_id, servicio_id, profesional_id, inicio, fin, fin_activa, estado, canal, grupo_id)
    values (pg_temp.v('na'), x, pg_temp.v('corte')::uuid, pg_temp.v('prof')::uuid, ini + make_interval(mins => 30 * (i - 1)), ini + make_interval(mins => 30 * i),
            ini + make_interval(mins => 30 * i), 'confirmada', 'web', g) returning id into x;
    insert into t values ('visita' || i, x);
    x := pg_temp.v('vera')::uuid;
  end loop;
end $$;
set local role authenticated;
select pg_temp.soy(pg_temp.v('a')::uuid);
select pg_temp.pon('k_visita1', public.crear_cobro_desde_cita(pg_temp.v('visita1')::uuid, 'efectivo')::text);
set constraints all immediate; set constraints all deferred;
-- En la caja son tres llamadas, una detras de otra; aqui, la misma transaccion. Se separan a mano.
reset role;
update public.cobros set created_at = created_at - interval '2 seconds' where id = pg_temp.v('k_visita1')::uuid;
update public.club_movimientos set creado_en = creado_en - interval '2 seconds' where socio_id = (select id from public.club_socios where cliente_id = pg_temp.v('vera')::uuid);
set local role authenticated;
select pg_temp.pon('k_visita2', public.crear_cobro_desde_cita(pg_temp.v('visita2')::uuid, 'efectivo')::text);
select pg_temp.pon('k_visita3', public.crear_cobro_desde_cita(pg_temp.v('visita3')::uuid, 'efectivo')::text);
set constraints all immediate; set constraints all deferred;
select pg_temp.comprobar('tres cortes y reservar una vez', pg_temp.saldo('vera') = 470);
select pg_temp.comprobar('y los tres cobros suman lo mismo', (select sum((public.club_de_cobro(pg_temp.v('k_visita' || i)::uuid)->>'dadas')::int) from generate_series(1, 3) i) = 470);

-- El vale de un corte paga el corte: no le quita fichas a lo que se compra en el mismo ticket.
reset role;
select pg_temp.pon('vale_vera', public.club_crear_vale((select id from public.club_socios where cliente_id = pg_temp.v('vera')::uuid), pg_temp.v('p_corte')::uuid, 0, 'regalo')::text);
select pg_temp.pon('vale_vera2', public.club_crear_vale((select id from public.club_socios where cliente_id = pg_temp.v('vera')::uuid), pg_temp.v('p_corte')::uuid, 0, 'regalo')::text);
set local role authenticated;
select pg_temp.pon('lineas', jsonb_build_array(jsonb_build_object('nombre', 'Corte', 'precio_cents', 1500, 'cantidad', 1, 'tipo', 'servicio'),
  jsonb_build_object('nombre', 'Sobre', 'precio_cents', 1000, 'cantidad', 1, 'tipo', 'producto', 'ref_id', pg_temp.v('producto')))::text);
select pg_temp.pon('antes', pg_temp.saldo('vera')::text);
select pg_temp.pon('clave_venta', gen_random_uuid()::text);
select pg_temp.pon('k_vera', public.club_cobrar_con_vale(pg_temp.v('vale_vera')::uuid, 'efectivo', 1500, 0, null, pg_temp.v('lineas')::jsonb, p_clave => pg_temp.v('clave_venta')::uuid)::text);
set constraints all immediate; set constraints all deferred;
select pg_temp.comprobar('corte con vale y 10 euros del puesto: 50', pg_temp.saldo('vera') = pg_temp.v('antes')::int + 50);
-- Se pierde la respuesta y se vuelve a mandar: el mismo cobro. Con otra clave es otra venta, y ese vale ya no vale.
select pg_temp.comprobar('la venta con vale repetida es la misma', public.club_cobrar_con_vale(pg_temp.v('vale_vera')::uuid, 'efectivo', 1500, 0, null, pg_temp.v('lineas')::jsonb, p_clave => pg_temp.v('clave_venta')::uuid)::text = pg_temp.v('k_vera'));
set constraints all immediate; set constraints all deferred;
select pg_temp.comprobar('y no suma otra vez', pg_temp.saldo('vera') = pg_temp.v('antes')::int + 50);
select pg_temp.comprobar('con otra clave no cuela', pg_temp.falla(format('select public.club_cobrar_con_vale(%L, ''efectivo'', 1500, 0, null, %L, p_clave => gen_random_uuid())', pg_temp.v('vale_vera'), pg_temp.v('lineas'))) = 'vale_no_valido');
select pg_temp.comprobar('ni sin ella', pg_temp.falla(format('select public.club_cobrar_con_vale(%L, ''efectivo'', 1500, 0, null, %L)', pg_temp.v('vale_vera'), pg_temp.v('lineas'))) = 'vale_no_valido');
select pg_temp.pon('antes', pg_temp.saldo('vera')::text);
select public.club_cobrar_con_vale(pg_temp.v('vale_vera2')::uuid, 'efectivo', 2000, 0, null, pg_temp.v('lineas')::jsonb) is not null;
set constraints all immediate; set constraints all deferred;
select pg_temp.comprobar('y con 5 euros mas de descuento, 25', pg_temp.saldo('vera') = pg_temp.v('antes')::int + 25);

-- Con una cita no hace falta clave: el vale ya dice en que cobro se uso.
reset role;
select pg_temp.pon('vale_vera3', public.club_crear_vale((select id from public.club_socios where cliente_id = pg_temp.v('vera')::uuid), pg_temp.v('p_corte')::uuid, 0, 'regalo')::text);
do $$
declare i integer; x uuid; ini timestamptz := date_trunc('hour', now()) - interval '9 days';
begin
  for i in 4..5 loop
    insert into public.citas (negocio_id, cliente_id, servicio_id, profesional_id, inicio, fin, fin_activa, estado, canal)
    values (pg_temp.v('na'), pg_temp.v('vera')::uuid, pg_temp.v('corte')::uuid, pg_temp.v('prof')::uuid, ini + i * interval '1 hour',
            ini + i * interval '1 hour' + interval '30 min', ini + i * interval '1 hour' + interval '30 min', 'completada', 'manual') returning id into x;
    insert into t values ('visita' || i, x);
  end loop;
end $$;
set local role authenticated;
select pg_temp.pon('k_visita4', public.club_cobrar_con_vale(pg_temp.v('vale_vera3')::uuid, 'efectivo', 1500, 0, pg_temp.v('visita4')::uuid)::text);
select pg_temp.comprobar('la cita con vale repetida es el mismo cobro', public.club_cobrar_con_vale(pg_temp.v('vale_vera3')::uuid, 'efectivo', 1500, 0, pg_temp.v('visita4')::uuid)::text = pg_temp.v('k_visita4'));
select pg_temp.comprobar('en otra cita, ese vale ya no vale', pg_temp.falla(format('select public.club_cobrar_con_vale(%L, ''efectivo'', 1500, 0, %L)', pg_temp.v('vale_vera3'), pg_temp.v('visita5'))) = 'vale_no_valido');
set constraints all immediate; set constraints all deferred;

-- Dar fichas a mano lleva clave: si se corta la red, repetirlo no las da dos veces.
select pg_temp.pon('antes', pg_temp.saldo('vera')::text);
select public.club_cambiar_socio(pg_temp.v('vera')::uuid, '{"fichas": 40, "nota": "por esperar", "clave": "mano-0001"}') is not null;
select pg_temp.comprobar('repetido no suma otra vez', (public.club_cambiar_socio(pg_temp.v('vera')::uuid, '{"fichas": 40, "nota": "por esperar", "clave": "mano-0001"}')->>'saldo')::int = pg_temp.v('antes')::int + 40);
select pg_temp.comprobar('otra vez de verdad, si', (public.club_cambiar_socio(pg_temp.v('vera')::uuid, '{"fichas": 40, "nota": "por esperar", "clave": "mano-0002"}')->>'saldo')::int = pg_temp.v('antes')::int + 80);

-- En el panel cuentan las personas que han entrado o tienen fichas, no todas las fichas de cliente que se han mirado.
select pg_temp.pon('antes', public.club_panel()->'mes'->>'personas');
reset role;
insert into public.clientes (negocio_id, nombre, telefono) values (pg_temp.v('na'), 'Mirada Solo', '600100031') returning pg_temp.pon('mirada', id::text);
set local role authenticated;
select public.club_de_cliente(pg_temp.v('mirada')::uuid) is not null;
select pg_temp.comprobar('abrir su ficha no la mete en el club', public.club_panel()->'mes'->>'personas' = pg_temp.v('antes'));
select public.club_cambiar_socio(pg_temp.v('mirada')::uuid, '{"fichas": 10, "nota": "de regalo"}') is not null;
select pg_temp.comprobar('con fichas, si', (public.club_panel()->'mes'->>'personas')::int = pg_temp.v('antes')::int + 1);
reset role;

-- 11. Traer a un amigo, reservando de verdad en la web.
do $$
declare x uuid; ini timestamptz := date_trunc('hour', now()) + interval '6 days'; y uuid;
begin
  insert into public.clientes (negocio_id, nombre, telefono) values (pg_temp.v('na'), 'Amigo Nuevo', '600100005') returning id into x;
  insert into public.citas (negocio_id, cliente_id, servicio_id, profesional_id, inicio, fin, fin_activa, estado, canal)
  values (pg_temp.v('na'), x, pg_temp.v('corte')::uuid, pg_temp.v('prof')::uuid, ini, ini + interval '30 min', ini + interval '30 min', 'confirmada', 'web') returning id into y;
  insert into t values ('amigo', x), ('cita_amigo', y);
end $$;
set local role anon;
select pg_temp.soy(null);
select pg_temp.comprobar('con otro telefono no cuela', public.club_me_invita('club-prueba', pg_temp.v('cita_amigo')::uuid, '699999999', pg_temp.v('codigo_lucas'))->>'error' = 'cita');
select pg_temp.comprobar('con un codigo que no es de nadie, tampoco', public.club_me_invita('club-prueba', pg_temp.v('cita_amigo')::uuid, '600100005', 'ZZZZZ')->>'error' = 'codigo');
select pg_temp.comprobar('con el de Lucas, si', public.club_me_invita('club-prueba', pg_temp.v('cita_amigo')::uuid, '+34 600 100 005', lower(pg_temp.v('codigo_lucas')))->>'ok' = 'true');
select pg_temp.comprobar('quien ya es cliente no cuenta', public.club_me_invita('club-prueba', pg_temp.v('cita_web')::uuid, '600100003', pg_temp.v('codigo_lucas'))->>'error' = 'ya_cliente');
reset role;
select pg_temp.pon('antes', pg_temp.saldo('lucas')::text);
set local role authenticated;
select pg_temp.soy(pg_temp.v('a')::uuid);
select pg_temp.comprobar('hasta que no paga, nada', pg_temp.saldo('lucas') = pg_temp.v('antes')::int);
select pg_temp.pon('cobro_amigo', public.crear_cobro_desde_cita(pg_temp.v('cita_amigo')::uuid, 'efectivo')::text);
set constraints all immediate; set constraints all deferred;
select pg_temp.comprobar('al pagar, 200 para Lucas', pg_temp.saldo('lucas') = pg_temp.v('antes')::int + 200);
select pg_temp.comprobar('y 150 + 20 + 100 para el amigo', pg_temp.saldo('amigo') = 270);
select pg_temp.comprobar('la caja se lo dice entero', (public.club_de_cobro(pg_temp.v('cobro_amigo')::uuid)->>'dadas')::int = 270);

-- 12. Dos fichas de la misma persona se juntan sin perder nada.
select pg_temp.pon('antes', (pg_temp.saldo('lucas') + pg_temp.saldo('lucas2'))::text);
select public.fusionar_clientes(pg_temp.v('lucas')::uuid, pg_temp.v('lucas2')::uuid) is not null;
set constraints all immediate; set constraints all deferred;
select pg_temp.comprobar('al unir dos fichas se suman', pg_temp.saldo('lucas') = pg_temp.v('antes')::int and pg_temp.saldo('lucas2') is null);

-- 13. Copia de sus datos, y borrarlos.
select pg_temp.comprobar('la copia de sus datos lleva el club y no la llave', (public.exportar_datos_cliente(pg_temp.v('marta')::uuid)->'club'->>'fichas')::int = pg_temp.saldo('marta')
  and public.exportar_datos_cliente(pg_temp.v('marta')::uuid)::text not like '%' || pg_temp.v('llave_marta') || '%');
reset role;
select pg_temp.comprobar('la del negocio tampoco reparte llaves', public.exportar_negocio_datos(pg_temp.v('na'))::text not like '%' || pg_temp.v('llave_marta') || '%');
select public.anonimizar_cliente_datos(pg_temp.v('na'), pg_temp.v('marta')::uuid) is not null;
select pg_temp.comprobar('quien pide borrarse sale del club', not exists (select 1 from public.club_socios where cliente_id = pg_temp.v('marta')::uuid)
  and exists (select 1 from public.club_vales where negocio_id = pg_temp.v('na') and socio_id is null));

-- 14. Lo que caduca.
set local role anon;
select pg_temp.soy(null);
select pg_temp.pon('vale_viejo', public.club_canjear(pg_temp.v('llave'), pg_temp.v('p_bebida')::uuid, 'canje-0100')->'vale'->>'id');
reset role;
select pg_temp.pon('antes', pg_temp.saldo('lucas')::text);
update public.club_vales set caduca_en = now() - interval '1 minute' where id = pg_temp.v('vale_viejo')::uuid;
update public.club_vales set estado = 'usado' where socio_id = (select id from public.club_socios where cliente_id = pg_temp.v('amigo')::uuid);
update public.club_socios set ultima_visita = now() - interval '7 months' where cliente_id = pg_temp.v('amigo')::uuid;
select public.club_diario() is not null;
select pg_temp.comprobar('un vale caducado devuelve sus fichas', pg_temp.saldo('lucas') = pg_temp.v('antes')::int + 100);
select pg_temp.comprobar('quien no vuelve en seis meses las pierde', pg_temp.saldo('amigo') = 0);

-- 15. La llave se cambia, y se puede echar a alguien.
set local role authenticated;
select pg_temp.soy(pg_temp.v('e')::uuid);
select pg_temp.pon('llave_nueva', public.club_cambiar_socio(pg_temp.v('lucas')::uuid, '{"llave_nueva": true}')->>'llave');
set local role anon;
select pg_temp.soy(null);
select pg_temp.comprobar('el enlace viejo deja de valer', public.club_entrar(pg_temp.v('llave'))->>'error' = 'llave' and public.club_entrar(pg_temp.v('llave_nueva'))->>'persona' = 'Lucas');
reset role;
set local role authenticated;
select pg_temp.soy(pg_temp.v('a')::uuid);
select public.club_cambiar_socio(pg_temp.v('lucas')::uuid, '{"bloqueado": true}') is not null;
set local role anon;
select pg_temp.soy(null);
select pg_temp.comprobar('bloqueado no entra', public.club_entrar(pg_temp.v('llave_nueva'))->>'error' = 'llave');
reset role;

-- 16. Si el club falla, se cobra igual.
alter table public.club_movimientos add constraint romper check (fichas < -99999) not valid;
set local role authenticated;
select pg_temp.soy(pg_temp.v('a')::uuid);
select pg_temp.pon('cobro_roto', pg_temp.cobrar('nico', '[{"nombre":"Corte","precio_cents":1500,"cantidad":1,"tipo":"servicio"}]')::text);
reset role;
select pg_temp.comprobar('un fallo del club no impide cobrar', exists (select 1 from public.cobros where id = pg_temp.v('cobro_roto')::uuid and estado = 'completado'));
alter table public.club_movimientos drop constraint romper;

-- 17. Anular y volver a cobrar deja a la persona como si se hubiera cobrado bien a la primera.
insert into public.clientes (negocio_id, nombre, telefono) values (pg_temp.v('na'), 'Rita Repite', '600100020') returning pg_temp.pon('rita', id::text);
insert into public.clientes (negocio_id, nombre, telefono) values (pg_temp.v('na'), 'Saul Casa', '600100021') returning pg_temp.pon('saul', id::text);
set local role authenticated;
select pg_temp.soy(pg_temp.v('a')::uuid);
select pg_temp.pon('r1', pg_temp.cobrar('rita', '[{"nombre":"Corte","precio_cents":1500,"cantidad":1,"tipo":"servicio"}]')::text);
reset role;
select pg_temp.pon('llave_rita', (select llave from public.club_socios where cliente_id = pg_temp.v('rita')::uuid));
select pg_temp.pon('sobre_rita', (select o.id::text from public.club_sobres o join public.club_socios s on s.id = o.socio_id where s.cliente_id = pg_temp.v('rita')::uuid));
set local role anon;
select pg_temp.soy(null);
select pg_temp.comprobar('gasta cien y abre su sobre', public.club_canjear(pg_temp.v('llave_rita'), pg_temp.v('p_bebida')::uuid, 'canje-rita')->'vale' is not null
  and jsonb_array_length(public.club_abrir_sobre(pg_temp.v('llave_rita'), pg_temp.v('sobre_rita')::uuid)->'cartas') = 3);
select pg_temp.pon('antes', pg_temp.saldo('rita')::text);
reset role;
set local role authenticated;
select pg_temp.soy(pg_temp.v('a')::uuid);
select public.anular_venta(pg_temp.v('r1')::uuid, 'era con tarjeta') is not null;
set constraints all immediate; set constraints all deferred;
select pg_temp.comprobar('al anular nunca baja de cero', pg_temp.saldo('rita') = greatest(0, pg_temp.v('antes')::int - 150));
select pg_temp.cobrar('rita', '[{"nombre":"Corte","precio_cents":1500,"cantidad":1,"tipo":"servicio"}]') is not null;
select pg_temp.comprobar('y al cobrar otra vez tiene lo mismo que tenia', pg_temp.saldo('rita') = pg_temp.v('antes')::int);
select pg_temp.comprobar('sin un segundo sobre', (public.club_de_cliente(pg_temp.v('rita')::uuid)->>'sobres')::int = 0);
select pg_temp.cobrar('rita', '[{"nombre":"Corte","precio_cents":1500,"cantidad":1,"tipo":"servicio"}]') is not null;
select pg_temp.comprobar('lo que debia se quita una sola vez', pg_temp.saldo('rita') = pg_temp.v('antes')::int + 150);
select pg_temp.pon('s1', pg_temp.cobrar('saul', '[{"nombre":"Corte","precio_cents":1500,"cantidad":1,"tipo":"servicio"}]')::text);
select public.anular_venta(pg_temp.v('s1')::uuid, 'era con tarjeta') is not null;
set constraints all immediate; set constraints all deferred;
select pg_temp.comprobar('un sobre sin abrir se va con su cobro', (public.club_de_cliente(pg_temp.v('saul')::uuid)->>'sobres')::int = 0);
select pg_temp.cobrar('saul', '[{"nombre":"Corte","precio_cents":1500,"cantidad":1,"tipo":"servicio"}]') is not null;
select pg_temp.comprobar('y vuelve con el siguiente', (public.club_de_cliente(pg_temp.v('saul')::uuid)->>'sobres')::int = 1 and pg_temp.saldo('saul') = 150);

-- El vale de algo de la estanteria: si se anula el cobro en el que se dio, vuelve a valer y vuelve a la estanteria.
select public.club_cambiar_socio(pg_temp.v('rita')::uuid, '{"fichas": 1000, "nota": "para la prueba"}') is not null;
select public.club_guardar_premio(jsonb_build_object('id', pg_temp.v('p_sobre'), 'nombre', 'Sobre de cartas', 'fichas', 600, 'al_mes', 100, 'por_persona', 9, 'coste_cents', 350, 'tipo', 'producto', 'producto_id', pg_temp.v('producto'))) is not null;
select public.club_guardar_premio(jsonb_build_object('id', pg_temp.v('p_corte'), 'nombre', 'Corte gratis', 'fichas', 300, 'al_mes', 100, 'por_persona', 9, 'coste_cents', 1500, 'tipo', 'servicio', 'servicio_id', pg_temp.v('corte'))) is not null;
set local role anon;
select pg_temp.soy(null);
select pg_temp.pon('vale_prod', public.club_canjear(pg_temp.v('llave_rita'), pg_temp.v('p_sobre')::uuid, 'canje-rita-2')->'vale'->>'id');
select pg_temp.pon('vale_corte', public.club_canjear(pg_temp.v('llave_rita'), pg_temp.v('p_corte')::uuid, 'canje-rita-3')->'vale'->>'id');
reset role;
select pg_temp.pon('stock', (select unidades::text from public.inventario where producto_id = pg_temp.v('producto')::uuid));
set local role authenticated;
select pg_temp.soy(pg_temp.v('a')::uuid);
select pg_temp.pon('r3', pg_temp.cobrar('rita', '[{"nombre":"Corte","precio_cents":1500,"cantidad":1,"tipo":"servicio"}]')::text);
select pg_temp.comprobar('dar el producto con el cobro', public.club_dar_vale(pg_temp.v('vale_prod')::uuid, pg_temp.v('r3')::uuid)->>'ok' = 'true');
select pg_temp.comprobar('sale de la estanteria', (select unidades from public.inventario where producto_id = pg_temp.v('producto')::uuid) = pg_temp.v('stock')::int - 1);
select public.anular_venta(pg_temp.v('r3')::uuid, 'se equivoco') is not null;
set constraints all immediate; set constraints all deferred;
select pg_temp.comprobar('anulado, vuelve a la estanteria', (select unidades from public.inventario where producto_id = pg_temp.v('producto')::uuid) = pg_temp.v('stock')::int);
select pg_temp.comprobar('y el vale vuelve a valer', public.club_dar_vale(pg_temp.v('vale_prod')::uuid)->>'ok' = 'true');
select pg_temp.comprobar('dado otra vez, sale otra vez', (select unidades from public.inventario where producto_id = pg_temp.v('producto')::uuid) = pg_temp.v('stock')::int - 1);

-- Lo que ve y lo que toca quien no lleva el negocio.
select pg_temp.comprobar('quien lo lleva ve lo cobrado en el mes', jsonb_typeof(public.club_panel()->'mes'->'facturado_cents') = 'number');
select pg_temp.comprobar('y lo que cuesta cada premio', jsonb_typeof(public.club_panel()->'premios'->0->'coste_cents') = 'number' and jsonb_typeof(public.club_panel()->'mes'->'coste_cents') = 'number');
select pg_temp.soy(pg_temp.v('e')::uuid);
select pg_temp.comprobar('el resto del equipo no', jsonb_typeof(public.club_panel()->'mes'->'facturado_cents') = 'null');
select pg_temp.comprobar('ni lo que cuestan los premios', jsonb_typeof(public.club_panel()->'mes'->'coste_cents') = 'null'
  and (public.club_panel()->'premios'->0) ? 'nombre' and not (public.club_panel()->'premios'->0) ? 'coste_cents');
select pg_temp.comprobar('si no puede con todo lo que pide, no se hace nada', public.club_cambiar_socio(pg_temp.v('rita')::uuid, '{"llave_nueva": true, "bloqueado": true}')->>'error' = 'solo_gestor');
reset role;
select pg_temp.comprobar('ni siquiera la llave', (select llave from public.club_socios where cliente_id = pg_temp.v('rita')::uuid) = pg_temp.v('llave_rita'));

-- 18. Un sobre nunca se queda a medias.
create function pg_temp.sobre(p text) returns uuid language sql security definer as $$
  insert into public.club_sobres (negocio_id, socio_id, creado_en, caduca_en)
  select s.negocio_id, s.id, now() - interval '40 days', now() + interval '30 days' from public.club_socios s where s.cliente_id = (select valor from t where clave = p)::uuid returning id $$;
update public.club_cartas set peso = 0 where negocio_id = pg_temp.v('na') and tipo <> 'premio';
do $$
declare k text := pg_temp.v('llave_rita'); x uuid := pg_temp.sobre('rita'); v jsonb; antes int; w jsonb;
begin
  select count(*) into antes from public.club_vales where negocio_id = pg_temp.v('na');
  v := public.club_abrir_sobre(k, x);
  perform pg_temp.comprobar('si solo queda la carta del premio, sale esa y nada mas', jsonb_array_length(v->'cartas') = 1 and jsonb_array_length(v->'vales') = 1);
  w := public.club_abrir_sobre(k, x);
  perform pg_temp.comprobar('y ese sobre no da otro premio', (w->>'repetido')::boolean and (select count(*) from public.club_vales where negocio_id = pg_temp.v('na')) = antes + 1);
  update public.club_cartas set peso = 0 where negocio_id = pg_temp.v('na');
  x := pg_temp.sobre('rita');
  perform pg_temp.comprobar('sin cartas no se abre', public.club_abrir_sobre(k, x)->>'error' = 'sin_cartas');
  perform pg_temp.comprobar('y se queda guardado para otro dia', (select abierto_en is null from public.club_sobres where id = x));
  update public.club_cartas set peso = 10, al_mes = (select count(*) + 1 from public.club_sobres o cross join lateral jsonb_array_elements(o.cartas) j
    where o.negocio_id = pg_temp.v('na') and j->>'id' = public.club_cartas.id::text) where negocio_id = pg_temp.v('na') and nombre = '30 fichas';
  v := public.club_abrir_sobre(k, x);
  perform pg_temp.comprobar('el tope al mes de una carta cuenta tambien dentro del sobre', jsonb_array_length(v->'cartas') = 1 and (v->'cartas'->0->>'fichas')::int = 30);
  update public.club_cartas set peso = 10, al_mes = null where negocio_id = pg_temp.v('na');
end $$;

-- Los de la casa los prueban con los sobres apagados; los demas no los ven.
set local role authenticated;
select pg_temp.soy(pg_temp.v('a')::uuid);
select public.club_guardar_ajustes('{"sobres": false}') is not null;
select public.club_cambiar_socio(pg_temp.v('saul')::uuid, '{"de_la_casa": true}') is not null;
reset role;
update public.club_sobres set creado_en = creado_en - interval '1 day' where socio_id = (select id from public.club_socios where cliente_id = pg_temp.v('saul')::uuid);
select pg_temp.pon('llave_saul', (select llave from public.club_socios where cliente_id = pg_temp.v('saul')::uuid));
select pg_temp.pon('sobre_rita', pg_temp.sobre('rita')::text);
set local role authenticated;
select pg_temp.soy(pg_temp.v('a')::uuid);
select pg_temp.cobrar('saul', '[{"nombre":"Corte","precio_cents":1500,"cantidad":1,"tipo":"servicio"}]') is not null;
set local role anon;
select pg_temp.soy(null);
select pg_temp.pon('entra', public.club_entrar(pg_temp.v('llave_saul'))::text);
select pg_temp.comprobar('con los sobres apagados, el de la casa tiene los suyos', jsonb_array_length(pg_temp.v('entra')::jsonb->'sobres') = 2);
select pg_temp.comprobar('y los abre', jsonb_array_length(public.club_abrir_sobre(pg_temp.v('llave_saul'), (pg_temp.v('entra')::jsonb->'sobres'->0->>'id')::uuid)->'cartas') = 3);
select pg_temp.comprobar('los demas ni los ven ni los abren', public.club_entrar(pg_temp.v('llave_rita'))->'sobres' = '[]'::jsonb
  and public.club_abrir_sobre(pg_temp.v('llave_rita'), pg_temp.v('sobre_rita')::uuid)->>'error' = 'sobre');
reset role;

-- 19. Una llamada con filtros se podria deshacer segun lo que salga: no se atiende.
set local session authorization authenticator;
set local role anon;
select pg_temp.comprobar('sin filtro se juega', public.club_jugar_carta(pg_temp.v('llave_saul'), 'ver', 0, 'filtro-0001') is not null);
select pg_temp.comprobar('con filtro, ni la ruleta', pg_temp.falla($q$ select 1 where (public.club_girar(pg_temp.v('llave_saul'), '{"rojo":5}', 'filtro-0002')->>'premio')::int > 0 $q$) = 'peticion_no_valida');
select pg_temp.comprobar('ni las cartas', pg_temp.falla($q$ select 1 where public.club_jugar_carta(pg_temp.v('llave_saul'), 'ver', 0, 'filtro-0003') is not null $q$) = 'peticion_no_valida');
select pg_temp.comprobar('ni un sobre', pg_temp.falla($q$ select 1 where public.club_abrir_sobre(pg_temp.v('llave_saul'), gen_random_uuid()) is not null $q$) = 'peticion_no_valida');
select pg_temp.comprobar('ni un codigo del directo', pg_temp.falla($q$ select 1 where public.club_usar_codigo(pg_temp.v('llave_saul'), 'XXXX') is not null $q$) = 'peticion_no_valida');
set local role authenticated;
select pg_temp.soy(pg_temp.v('e')::uuid);
select pg_temp.comprobar('ni el PIN del propietario', pg_temp.falla($q$ select 1 where public.verificar_pin_propietario('0000') $q$) = 'peticion_no_valida');
reset session authorization;
reset role;

-- 20. Lo que no pudo entrar en su momento entra por la noche.
delete from public.club_movimientos m using public.club_socios s where s.id = m.socio_id and s.cliente_id = pg_temp.v('saul')::uuid;
update public.club_socios set saldo = 0 where cliente_id = pg_temp.v('saul')::uuid;
select public.club_diario() is not null;
select pg_temp.comprobar('un cobro que se quedo sin sus fichas las recibe', pg_temp.saldo('saul') = 300);
select public.club_diario() is not null;
select pg_temp.comprobar('y solo una vez', pg_temp.saldo('saul') = 300);

-- 21. Un servicio que se borra: el vale sigue valiendo lo que valia.
delete from public.citas where negocio_id = pg_temp.v('na') and servicio_id = pg_temp.v('corte')::uuid and not coalesce(cobrada, false);
update public.club_vales set servicio_id = null where id = pg_temp.v('vale_corte')::uuid;
set local role authenticated;
select pg_temp.soy(pg_temp.v('a')::uuid);
select pg_temp.comprobar('el vale del corte sigue siendo de 15 euros', (select (x->>'valor_cents')::int from jsonb_array_elements(public.club_vales_por_dar()) x where x->>'id' = pg_temp.v('vale_corte')) = 1500);
reset role;

-- 22. Apagarlo.
set local role authenticated;
select pg_temp.soy(gen_random_uuid(), 'club-staff@prueba.invalid');
select public.staff_club(pg_temp.v('na'), false) is not null;
select pg_temp.soy(pg_temp.v('a')::uuid);
select pg_temp.comprobar('apagado, el negocio no lo vuelve a encender', public.club_panel() is null and public.club_guardar_ajustes('{"activo": true, "abierto": true}')->>'error' = 'club');
set local role anon;
select pg_temp.soy(null);
select pg_temp.comprobar('y la pagina desaparece', public.club_publico('club-prueba') is null);
reset role;

-- 23. La vigilancia lo conoce.
select set_config('request.jwt.claims', '{"role":"service_role"}', true) is not null;
select pg_temp.comprobar('ninguna funcion del club sale como abierta sin querer', not exists (select 1 from public.vigilancia_bd() v where v.clave like '%club%'));
select pg_temp.comprobar('ni en la superficie publica', not exists (select 1 from jsonb_array_elements(public.vigilancia_bd_superficie_anon()) h where h::text like '%club\_%'));
select pg_temp.comprobar('la baja de un negocio conoce sus tablas', not exists (select 1 from jsonb_array_elements(public.vigilancia_bd_baja_salon()) h where h->>'funcion' like 'club%'));
select pg_temp.comprobar('lo que sortea o compara un PIN no admite filtros', not exists (select 1 from public.vigilancia_bd_ecosistema() v where v.clave like 'bd/peticion-con-filtro-%'));
create function public.prueba_sorteo() returns integer language plpgsql as $$ begin return public.club_azar(6); end $$;
grant execute on function public.prueba_sorteo() to authenticated;
select pg_temp.comprobar('y si alguien hace una nueva sin esa puerta, se ve', exists (select 1 from public.vigilancia_bd_ecosistema() v where v.clave = 'bd/peticion-con-filtro-prueba_sorteo' and v.nivel = 'bloqueante'));
drop function public.prueba_sorteo();
select pg_temp.comprobar('los saldos cuadran', not exists (select 1 from public.vigilancia_bd_invariantes() v where v.clave like '%club%'));
update public.club_socios set saldo = saldo + 1 where cliente_id = pg_temp.v('nico')::uuid;
select pg_temp.comprobar('y si alguien toca un saldo por fuera, se ve', exists (select 1 from public.vigilancia_bd_invariantes() v where v.clave like '%club-saldo%' and v.nivel = 'bloqueante'));
select 'TODO BIEN';
rollback;
