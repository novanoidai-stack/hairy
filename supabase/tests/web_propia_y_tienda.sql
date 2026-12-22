-- Prueba de la web de cada negocio (20261222190000) y de la tienda con apartados (20261222210000), con los
-- permisos de verdad. Solo sobre la copia restaurada, nunca sobre produccion:
--   CONSERVAR_CONTENEDOR=1 node scripts/restaurar-bd-prueba.mjs
--   podman exec -i mecha-restauracion-prueba psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 \
--     < supabase/tests/web_propia_y_tienda.sql
-- Todo va en una transaccion que se deshace. Si algo no cuadra, para con el texto de lo que esperaba.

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
-- La peticion publica llega con su rol: de ahi sale si hace falta la comprobacion de robots.
create function pg_temp.visita(p_ip text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('request.jwt.claim.role', 'anon', true);
  perform set_config('request.headers', json_build_object('x-forwarded-for', p_ip, 'cf-connecting-ip', p_ip)::text, true);
end $$;

-- 1. Dos negocios, un empleado y alguien del staff.
do $$
declare
  a uuid := gen_random_uuid(); e uuid := gen_random_uuid(); c uuid := gen_random_uuid(); na text; nc text; x uuid;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
    (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'web-duena@prueba.invalid', '{"salon":"Web Prueba","nombre":"Ana"}', now(), now()),
    (c, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'web-otro@prueba.invalid', '{"salon":"Web Ajena","nombre":"Otro"}', now(), now());
  insert into auth.users (id, instance_id, aud, role, email, invited_at, raw_user_meta_data, created_at, updated_at) values
    (e, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'web-empleado@prueba.invalid', now(), '{}', now(), now());
  select negocio_id into na from public.profiles where id = a;
  select negocio_id into nc from public.profiles where id = c;
  insert into public.profiles (id, email, nombre, role, negocio_id, plan, suscripcion_estado, trial_ends_at)
  values (e, 'web-empleado@prueba.invalid', 'Emi', 'employee', na, 'estudio', 'prueba', now() + interval '30 days')
  on conflict (id) do update set role = 'employee', negocio_id = excluded.negocio_id;
  perform set_config('mecha.identity_ctx', '1', true);
  update public.profiles set plan = 'estudio' where negocio_id in (na, nc);
  perform set_config('mecha.identity_ctx', '', true);
  insert into t values ('a', a), ('e', e), ('c', c), ('na', na), ('nc', nc);

  insert into public.negocio_portal (negocio_id, slug, nombre_publico, portal_activo, captcha_activo, color_acento, direccion, codigo_postal, ciudad)
  values (na, 'web-prueba', 'Web Prueba', true, true, '#111111', 'Calle Mayor, 1', '28041', 'Madrid')
  on conflict (negocio_id) do update set slug = excluded.slug, nombre_publico = excluded.nombre_publico, portal_activo = true,
    captcha_activo = true, color_acento = excluded.color_acento, direccion = excluded.direccion;
  insert into public.negocio_portal (negocio_id, slug, nombre_publico, portal_activo) values (nc, 'web-ajena', 'Web Ajena', true)
  on conflict (negocio_id) do update set slug = excluded.slug, portal_activo = true;
  insert into public.servicios (negocio_id, nombre, precio, duracion_activa_min, activo, reservable_online) values
    (na, 'Corte', 15, 30, true, true), (na, 'Tinte', 0, 90, true, false), (na, 'Retirado', 9, 30, false, true);
  insert into public.profesionales (negocio_id, nombre, color, activo, telefono, email) values (na, 'Dani', '#111111', true, '600999888', 'dani@prueba.invalid');
  delete from public.negocio_horarios where negocio_id = na;
  insert into public.negocio_horarios (negocio_id, dia_semana, abierto, apertura, cierre)
    select na, d, d < 6, '10:00', case when d = 5 then '14:00' else '21:00' end from generate_series(0, 6) d;

  insert into public.productos (negocio_id, nombre, descripcion, categoria, precio_cents, activo) values (na, 'Carta rara', 'Edicion de 1999', 'cartas', 1250, true) returning id into x;
  insert into t values ('carta', x); insert into public.inventario (negocio_id, producto_id, unidades) values (na, x, 1);
  insert into public.productos (negocio_id, nombre, categoria, precio_cents, activo) values (na, 'Sobre', 'cartas', 495, true) returning id into x;
  insert into t values ('sobre', x); insert into public.inventario (negocio_id, producto_id, unidades) values (na, x, 12);
  insert into public.productos (negocio_id, nombre, categoria, precio_cents, activo) values (na, 'Tinte de barba', 'color', 900, true) returning id into x;
  insert into t values ('interno', x); insert into public.inventario (negocio_id, producto_id, unidades) values (na, x, 5);

  insert into public.clientes (negocio_id, nombre, telefono) values (na, 'Lucas Prueba', '600100001') returning id into x; insert into t values ('lucas', x);
  insert into public.clientes (negocio_id, nombre, telefono) values (na, 'Lucas Repetido', '+34 600 100 011') returning id into x; insert into t values ('lucas2', x);
  insert into public.clientes (negocio_id, nombre, telefono, bloqueado) values (na, 'Nadia Bloqueada', '600100066', true) returning id into x; insert into t values ('nadia', x);
end $$;
insert into public.staff (email) values ('web-staff@prueba.invalid') on conflict do nothing;
do $$ declare s uuid := gen_random_uuid(); begin
  insert into auth.users (id, instance_id, aud, role, email, invited_at, raw_user_meta_data, created_at, updated_at)
  values (s, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'web-staff@prueba.invalid', now(), '{}', now(), now());
  insert into t values ('s', s);
end $$;

-- 2. Sin web propia no hay portada, y lo demas sigue igual.
set local role anon;
select pg_temp.visita('203.0.113.1');
select pg_temp.comprobar('sin web propia no hay portada', public.web_negocio('web-prueba') is null);
select pg_temp.comprobar('ni sale en la lista del build', not (public.webs_propias() @> '[{"slug":"web-prueba"}]'));
select pg_temp.comprobar('la reserva ya trae la marca, sin web', public.portal_info('web-prueba')->'negocio'->'marca' @>
  '{"tema":"claro","dominio":null,"nombre":"Web Prueba","paginas":{"inicio":false,"reservar":true,"club":false,"tienda":null,"domicilio":false}}');
select pg_temp.comprobar('nadie lee la tabla', pg_temp.falla('select * from public.negocio_web') like '%permission denied%');
select pg_temp.comprobar('ni las piezas de dentro', pg_temp.falla('select public.marca_negocio(''x'')') like '%permission denied%');
reset role;
set local role authenticated;
select pg_temp.soy(pg_temp.v('a')::uuid, 'web-duena@prueba.invalid');
select pg_temp.comprobar('el negocio no se la pone solo', pg_temp.falla(format('select public.staff_web(%L, ''{"activa":true}'')', pg_temp.v('na'))) = 'solo_staff');
select pg_temp.comprobar('la direccion se cambia mientras no hay web', pg_temp.falla(format('update public.negocio_portal set slug = ''web-prueba-2'' where negocio_id = %L', pg_temp.v('na'))) = 'no ha fallado');
update public.negocio_portal set slug = 'web-prueba' where negocio_id = pg_temp.v('na');

-- 3. El staff la enciende.
select pg_temp.soy(pg_temp.v('s')::uuid, 'web-staff@prueba.invalid');
select pg_temp.comprobar('el staff la enciende', public.staff_web(pg_temp.v('na'), '{"dominio":" Web-Prueba.mechaa.es ","tema":"oscuro","icono_url":"https://ejemplo.invalid/i.png"}')
  @> '[{"slug":"web-prueba","dominio":"web-prueba.mechaa.es","tema":"oscuro","activa":true}]');
select pg_temp.comprobar('nace sin salir en los buscadores', public.staff_web() @> jsonb_build_array(jsonb_build_object('negocio_id', pg_temp.v('na'), 'buscadores', false)));
select pg_temp.comprobar('y el staff la ensena cuando toca', public.staff_web(pg_temp.v('na'), '{"buscadores":true}') @> jsonb_build_array(jsonb_build_object('buscadores', true)));
select pg_temp.comprobar('no se le escapan columnas', public.staff_web(pg_temp.v('na'), '{"negocio_id":"otro","creado_en":"2001-01-01"}') @> jsonb_build_array(jsonb_build_object('negocio_id', pg_temp.v('na'))));
select pg_temp.comprobar('un dominio mal escrito no entra', pg_temp.falla(format('select public.staff_web(%L, ''{"dominio":"https://x.es/"}'')', pg_temp.v('na'))) like '%dominio%');
select pg_temp.comprobar('ni un tema inventado', pg_temp.falla(format('select public.staff_web(%L, ''{"tema":"neon"}'')', pg_temp.v('na'))) like '%tema%');
select pg_temp.comprobar('ni dos con el mismo', pg_temp.falla(format('select public.staff_web(%L, ''{"dominio":"web-prueba.mechaa.es"}'')', pg_temp.v('nc'))) like '%duplicate key%');
reset role;

set local role authenticated;
select pg_temp.soy(pg_temp.v('a')::uuid, 'web-duena@prueba.invalid');
select pg_temp.comprobar('con web propia el enlace no se cambia', pg_temp.falla(format('update public.negocio_portal set slug = ''otro'' where negocio_id = %L', pg_temp.v('na'))) = 'slug_con_web_propia');
select pg_temp.comprobar('lo demas del portal si', pg_temp.falla(format('update public.negocio_portal set descripcion = ''La barberia'', slug = ''web-prueba'' where negocio_id = %L', pg_temp.v('na'))) = 'no ha fallado');
select pg_temp.comprobar('sus redes', pg_temp.falla(format('update public.negocio_portal set redes = ''{"instagram":"https://www.instagram.com/prueba"}'' where negocio_id = %L', pg_temp.v('na'))) = 'no ha fallado');
select pg_temp.comprobar('una red que no es un enlace, no', pg_temp.falla(format('update public.negocio_portal set redes = ''{"instagram":"javascript:alert(1)"}'' where negocio_id = %L', pg_temp.v('na'))) like '%redes%');
select pg_temp.comprobar('ni una que no conocemos', pg_temp.falla(format('update public.negocio_portal set redes = ''{"mia":"https://x.es/abc"}'' where negocio_id = %L', pg_temp.v('na'))) like '%redes%');
select pg_temp.comprobar('el programa sabe su marca', public.mi_marca() @> '{"dominio":"web-prueba.mechaa.es","tema":"oscuro","slug":"web-prueba"}');
reset role;

set local role anon;
select pg_temp.visita('203.0.113.1');
select pg_temp.pon('w', public.web_negocio('WEB-prueba ')::text);
select pg_temp.comprobar('la portada trae lo suyo', pg_temp.v('w')::jsonb @> '{"nombre":"Web Prueba","tema":"oscuro","descripcion":"La barberia","redes":{"instagram":"https://www.instagram.com/prueba"},"direccion":"Calle Mayor, 1","zona":"Europe/Madrid"}');
select pg_temp.comprobar('servicios activos, tambien los que no se reservan', jsonb_array_length(pg_temp.v('w')::jsonb->'servicios') = 2 and pg_temp.v('w') not like '%Retirado%');
select pg_temp.comprobar('siete dias de horario', jsonb_array_length(pg_temp.v('w')::jsonb->'horario') = 7);
select pg_temp.comprobar('del equipo, el nombre y la foto; nunca su movil ni su correo', pg_temp.v('w') like '%Dani%' and pg_temp.v('w') not like '%600999888%' and pg_temp.v('w') not like '%dani@prueba%');
select pg_temp.comprobar('nada interno', pg_temp.v('w') not like '%' || pg_temp.v('na') || '%');
select pg_temp.comprobar('sale en la lista del build', public.webs_propias() @> '[{"slug":"web-prueba"}]' and not (public.webs_propias() @> '[{"slug":"web-ajena"}]'));
reset role;

-- 3b. Lo que Ajustes dice que no sale, no sale.
insert into public.servicios (negocio_id, nombre, precio, duracion_activa_min, activo, reservable_online, es_puntual)
  values (pg_temp.v('na'), 'Arreglo de una cita', 12, 30, true, true, true);
insert into public.cierres_negocio (negocio_id, fecha)
  select pg_temp.v('na'), d::date from generate_series(current_date + 20, current_date + 55, interval '1 day') d where extract(isodow from d) <> 7;
insert into public.cierres_negocio (negocio_id, fecha) values (pg_temp.v('na'), current_date + 90);
select pg_temp.pon('ultimo', (select max(fecha)::text from public.cierres_negocio where negocio_id = pg_temp.v('na') and fecha < current_date + 60));
set local role anon;
select pg_temp.visita('203.0.113.1');
select pg_temp.comprobar('un servicio de una sola cita no sale en la portada', public.web_negocio('web-prueba')::text not like '%Arreglo de una cita%');
select pg_temp.comprobar('ni al reservar', public.portal_info('web-prueba')::text not like '%Arreglo de una cita%' and public.portal_info('web-prueba')::text like '%Corte%');
select pg_temp.comprobar('ni en el buscador', coalesce(public.salon_directorio_publico('web-prueba')::text, '') not like '%Arreglo de una cita%'
  and coalesce(public.buscar_salones_publico(p_texto => 'Arreglo de una cita')::text, '') not like '%web-prueba%');
select pg_temp.comprobar('unas vacaciones largas salen enteras', (select max(f) from jsonb_array_elements_text(public.web_negocio('web-prueba')->'cierres') f) = pg_temp.v('ultimo'));
reset role;
delete from public.cierres_negocio where negocio_id = pg_temp.v('na');
update public.negocio_portal set mostrar_precios = 'tras_seleccion' where negocio_id = pg_temp.v('na');
set local role anon;
select pg_temp.comprobar('con los precios al elegir, la portada no los dice', not exists (
  select 1 from jsonb_array_elements(public.web_negocio('web-prueba')->'servicios') s where s->>'precio' is not null));
reset role;
update public.negocio_portal set mostrar_precios = 'catalogo' where negocio_id = pg_temp.v('na');
set local role anon;
select pg_temp.comprobar('y en el catalogo, si', exists (
  select 1 from jsonb_array_elements(public.web_negocio('web-prueba')->'servicios') s where (s->>'precio')::numeric = 15));
reset role;

-- 4. La red, desde la web de quien da el sello.
insert into public.red_certificadores (negocio_id, activa) values (pg_temp.v('na'), true);
set local role anon;
select pg_temp.visita('203.0.113.2');
select pg_temp.comprobar('su pagina de domicilio lleva su marca', public.red_buscar(null, 'web-prueba')->'marca'->>'nombre' = 'Web Prueba' and jsonb_array_length(public.red_buscar(null, 'web-prueba')->'redes') = 1);
select pg_temp.comprobar('la de otro que no da el sello, vacia', public.red_buscar(null, 'web-ajena') @> '{"redes":[],"barberos":[]}');
select pg_temp.comprobar('el aviso queda en la suya', public.red_avisame('28041', '600200300', true, 'web-prueba')->>'ok' = 'true');
select pg_temp.comprobar('y en la de otro no se puede', public.red_avisame('28041', '600200301', true, 'web-ajena')->>'error' = 'cerrada');
reset role;
select pg_temp.comprobar('guardado con su nombre', exists (select 1 from public.red_avisos where negocio_id = pg_temp.v('na') and telefono like '%600200300'));
select pg_temp.comprobar('mientras no haya quien vaya, no sale en el menu', public.paginas_negocio(pg_temp.v('na'))->>'domicilio' = 'false');
set local role anon;
select pg_temp.comprobar('en la pagina de todos sale porque admite gente', exists (select 1 from jsonb_array_elements(public.red_buscar()->'redes') r where r->>'nombre' = 'Web Prueba'));
reset role;
update public.red_certificadores set admite = false where negocio_id = pg_temp.v('na');
set local role anon;
select pg_temp.comprobar('sin admitir y sin nadie, ahi tampoco', not exists (select 1 from jsonb_array_elements(public.red_buscar()->'redes') r where r->>'nombre' = 'Web Prueba'));
select pg_temp.comprobar('pero la suya sigue abierta para dejar aviso', jsonb_array_length(public.red_buscar(null, 'web-prueba')->'redes') = 1);
reset role;

-- 5. La tienda: la abre el negocio.
set local role authenticated;
select pg_temp.soy(pg_temp.v('e')::uuid, 'web-empleado@prueba.invalid');
select pg_temp.comprobar('un empleado la ve', public.tienda_panel()->'ajustes'->>'abierta' = 'false');
select pg_temp.comprobar('pero no la cambia', pg_temp.falla('select public.tienda_guardar(''{"abierta":true}'')') <> 'no ha fallado');
select pg_temp.soy(pg_temp.v('a')::uuid, 'web-duena@prueba.invalid');
select pg_temp.comprobar('la duena la abre y le pone nombre', public.tienda_guardar('{"abierta":true,"nombre":" Cartas ","nota":"Se pagan al recogerlas."}')->'ajustes' @> '{"abierta":true,"nombre":"Cartas","dias":1,"por_persona":3}');
select pg_temp.comprobar('un valor fuera de sitio se rechaza', public.tienda_guardar('{"dias":99}')->>'error' = 'valor' and public.tienda_guardar('{"nombre":""}')->>'error' = 'valor' and public.tienda_guardar('{"dias":"hola"}')->>'error' = 'valor');
select pg_temp.comprobar('y no cambia nada', public.tienda_panel()->'ajustes' @> '{"dias":1,"nombre":"Cartas"}');
-- Con el portal apagado no se abre, pero lo demas se puede seguir cambiando y cerrarla tambien.
update public.negocio_portal set portal_activo = false where negocio_id = pg_temp.v('na');
select pg_temp.comprobar('con el portal apagado se cambia lo demas', public.tienda_guardar('{"dias":2}')->'ajustes' @> '{"abierta":true,"dias":2}' and not (public.tienda_panel()->>'viva')::boolean);
select pg_temp.comprobar('se puede cerrar', public.tienda_guardar('{"abierta":false}')->'ajustes'->>'abierta' = 'false');
select pg_temp.comprobar('y volver a abrirla no', public.tienda_guardar('{"abierta":true}')->>'error' = 'sin_portal');
update public.negocio_portal set portal_activo = true where negocio_id = pg_temp.v('na');
select pg_temp.comprobar('con el portal encendido, si', public.tienda_guardar('{"abierta":true,"dias":1}')->'ajustes' @> '{"abierta":true,"dias":1}');
select pg_temp.comprobar('sin nada en la web, no sale en el menu', public.mi_marca()->'paginas'->>'tienda' is null);
update public.productos set escaparate = true, escaparate_nota = 'Casi nueva, en ingles' where id = pg_temp.v('carta')::uuid;
update public.productos set escaparate = true where id = pg_temp.v('sobre')::uuid;
select pg_temp.comprobar('con productos, sale con su nombre', public.mi_marca()->'paginas'->>'tienda' = 'Cartas');
select pg_temp.comprobar('se apunta desde cuando esta', (select escaparate_desde is not null from public.productos where id = pg_temp.v('carta')::uuid));
select pg_temp.comprobar('nadie toca los apartados a mano', pg_temp.falla('select * from public.tienda_apartados') like '%permission denied%');
select pg_temp.comprobar('y se sabe si se puede abrir desde la calle', (public.tienda_panel()->>'viva')::boolean);
-- Lo que no tiene precio, o se mide en mililitros, no sale aunque este marcado.
update public.productos set escaparate = true, precio_cents = 0 where id = pg_temp.v('interno')::uuid;
select pg_temp.comprobar('sin precio no cuenta', (public.tienda_panel()->>'en_la_web')::int = 2);
select pg_temp.comprobar('ni sale', public.tienda_publica('web-prueba')::text not like '%Tinte de barba%');
update public.productos set precio_cents = 900, unidad_medida = 'mililitros' where id = pg_temp.v('interno')::uuid;
select pg_temp.comprobar('en mililitros tampoco', public.tienda_publica('web-prueba')::text not like '%Tinte de barba%' and (public.tienda_panel()->>'en_la_web')::int = 2);
update public.productos set unidad_medida = 'unidades' where id = pg_temp.v('interno')::uuid;
select pg_temp.comprobar('por unidades y con precio, si', public.tienda_publica('web-prueba')::text like '%Tinte de barba%');
update public.productos set escaparate = false where id = pg_temp.v('interno')::uuid;
-- Que sale a la calle lo decide quien lleva el negocio.
select pg_temp.soy(pg_temp.v('e')::uuid, 'web-empleado@prueba.invalid');
select pg_temp.comprobar('un empleado no saca nada a la web', pg_temp.falla(format('update public.productos set escaparate = true where id = %L', pg_temp.v('interno'))) = 'solo_gestor');
select pg_temp.comprobar('ni lo quita', pg_temp.falla(format('update public.productos set escaparate = false where id = %L', pg_temp.v('carta'))) = 'solo_gestor');
select pg_temp.comprobar('ni lo crea ya puesto', pg_temp.falla(format('insert into public.productos (negocio_id, nombre, precio_cents, escaparate) values (%L, ''Colado'', 100, true)', pg_temp.v('na'))) = 'solo_gestor');
select pg_temp.comprobar('lo demas lo sigue cambiando', pg_temp.falla(format('update public.productos set descripcion = ''Edicion de 1999'', escaparate = true where id = %L', pg_temp.v('carta'))) = 'no ha fallado');
reset role;

set local role anon;
select pg_temp.visita('203.0.113.3');
select pg_temp.pon('tp', public.tienda_publica('web-prueba')::text);
select pg_temp.comprobar('se ve lo que esta en la web y nada mas', jsonb_array_length(pg_temp.v('tp')::jsonb->'productos') = 2 and pg_temp.v('tp') not like '%Tinte de barba%');
select pg_temp.comprobar('con su precio, su nota y lo que queda', pg_temp.v('tp')::jsonb->'productos' @> '[{"nombre":"Carta rara","precio_cents":1250,"nota":"Casi nueva, en ingles","quedan":1}]');
select pg_temp.comprobar('de mucho no se dice cuanto', pg_temp.v('tp')::jsonb->'productos' @> '[{"nombre":"Sobre","quedan":6}]');
select pg_temp.comprobar('se guarda hasta un cierre', (pg_temp.v('tp')::jsonb->'tienda'->>'hasta')::timestamptz > now());
select pg_temp.comprobar('nada interno', pg_temp.v('tp') not like '%' || pg_temp.v('na') || '%' and pg_temp.v('tp') not like '%coste%' and pg_temp.v('tp') not like '%proveedor%');

-- 6. Apartar sin cuenta: nombre, movil y la comprobacion de robots.
select pg_temp.comprobar('sin nombre no', public.tienda_apartar('web-prueba', pg_temp.v('carta')::uuid, 1, 'clave-0001')->>'error' = 'nombre');
select pg_temp.comprobar('sin movil no', public.tienda_apartar('web-prueba', pg_temp.v('carta')::uuid, 1, 'clave-0001', null, 'Eva Nueva', '12')->>'error' = 'telefono');
select pg_temp.comprobar('sin comprobar que no es un robot, no', public.tienda_apartar('web-prueba', pg_temp.v('carta')::uuid, 1, 'clave-0001', null, 'Eva Nueva', '600300400')->>'error' = 'captcha');
reset role;
insert into public.captcha_tokens (contexto) values ('general') returning pg_temp.pon('cap1', id::text);
insert into public.captcha_tokens (contexto) values ('general') returning pg_temp.pon('cap2', id::text);
insert into public.captcha_tokens (contexto) values ('general') returning pg_temp.pon('cap3', id::text);
insert into public.captcha_tokens (contexto) values ('general') returning pg_temp.pon('cap4', id::text);
insert into public.captcha_tokens (contexto) values ('general') returning pg_temp.pon('cap5', id::text);
set local role anon;
select pg_temp.pon('ap1', public.tienda_apartar('web-prueba', pg_temp.v('carta')::uuid, 1, 'clave-0001', null, '  Eva   Nueva ', '+34 600 300 400', pg_temp.v('cap1'))::text);
select pg_temp.comprobar('apartada, con su codigo', pg_temp.v('ap1')::jsonb->>'codigo' ~ '^[A-Z0-9]{4}$' and pg_temp.v('ap1')::jsonb->>'estado' = 'apartado');
select pg_temp.comprobar('el mismo envio otra vez contesta lo mismo', public.tienda_apartar('web-prueba', pg_temp.v('carta')::uuid, 1, 'clave-0001', null, 'Eva Nueva', '600300400', null)::jsonb = pg_temp.v('ap1')::jsonb);
select pg_temp.comprobar('ya no queda para nadie', public.tienda_publica('web-prueba')->'productos' @> '[{"nombre":"Carta rara","quedan":0}]');
select pg_temp.comprobar('y otro no la puede apartar', public.tienda_apartar('web-prueba', pg_temp.v('carta')::uuid, 1, 'clave-0002', null, 'Otro Mas', '600300401', pg_temp.v('cap2'))->>'error' = 'agotado');
select pg_temp.comprobar('lo que no esta en la web no se aparta', public.tienda_apartar('web-prueba', pg_temp.v('interno')::uuid, 1, 'clave-0003', null, 'Otro Mas', '600300401', pg_temp.v('cap3'))->>'error' = 'producto');
select pg_temp.comprobar('ni mas de las que tocan por persona', public.tienda_apartar('web-prueba', pg_temp.v('sobre')::uuid, 3, 'clave-0004', null, 'Eva Nueva', '600300400', pg_temp.v('cap4'))->>'error' = 'tope');
select pg_temp.comprobar('a quien esta bloqueado no se le dice por que', public.tienda_apartar('web-prueba', pg_temp.v('sobre')::uuid, 1, 'clave-0005', null, 'Nadia', '600100066', pg_temp.v('cap5'))->>'error' = 'limite');
select pg_temp.comprobar('su movil ve lo suyo', jsonb_array_length(public.tienda_mios(array[(pg_temp.v('ap1')::jsonb->>'id')::uuid, gen_random_uuid()])) = 1);
select pg_temp.comprobar('una tienda que no existe', public.tienda_publica('web-ajena') is null and public.tienda_apartar('web-ajena', pg_temp.v('carta')::uuid, 1, 'clave-0006')->>'error' = 'cerrada');
select pg_temp.comprobar('lo suelta', public.tienda_soltar((pg_temp.v('ap1')::jsonb->>'id')::uuid)->>'estado' = 'soltado');
select pg_temp.comprobar('y vuelve a estar para todos', public.tienda_publica('web-prueba')->'productos' @> '[{"nombre":"Carta rara","quedan":1}]');
select pg_temp.comprobar('soltar dos veces no rompe nada', public.tienda_soltar((pg_temp.v('ap1')::jsonb->>'id')::uuid)->>'estado' = 'soltado');
select pg_temp.comprobar('soltar lo de nadie, tampoco', public.tienda_soltar(gen_random_uuid())->>'error' = 'apartado');
reset role;

-- 7. Con la llave del club no se pregunta nada.
insert into public.club_ajustes (negocio_id, activo, abierto) values (pg_temp.v('na'), true, true);
select pg_temp.pon('socio', public.club_asegurar_socio(pg_temp.v('na'), pg_temp.v('lucas')::uuid)::text);
select pg_temp.pon('llave', (select llave from public.club_socios where id = pg_temp.v('socio')::uuid));
set local role anon;
select pg_temp.visita('203.0.113.4');
select pg_temp.comprobar('una llave inventada no vale', public.tienda_apartar('web-prueba', pg_temp.v('sobre')::uuid, 1, 'clave-0010', repeat('a', 36))->>'error' = 'llave');
select pg_temp.pon('ap2', public.tienda_apartar('web-prueba', pg_temp.v('sobre')::uuid, 2, 'clave-0011', pg_temp.v('llave'))::text);
select pg_temp.comprobar('con la suya, un toque', pg_temp.v('ap2')::jsonb @> '{"estado":"apartado","unidades":2,"producto":"Sobre"}');
select pg_temp.comprobar('con el club abierto se dice cuantas fichas da', public.tienda_publica('web-prueba')->>'fichas_por_euro' = '5');
select pg_temp.comprobar('no pasa del tope', public.tienda_apartar('web-prueba', pg_temp.v('sobre')::uuid, 2, 'clave-0012', pg_temp.v('llave'))->>'error' = 'tope');
-- El wifi del local es una sola conexion.
select pg_temp.visita('203.0.113.77');
do $$
declare v jsonb; i int;
begin
  for i in 1..60 loop v := public.tienda_apartar('web-prueba', pg_temp.v('sobre')::uuid, 1, 'wifi-' || lpad(i::text, 5, '0')); end loop;
  perform pg_temp.comprobar('sesenta envios desde el mismo wifi se atienden', v->>'error' = 'nombre');
  v := public.tienda_apartar('web-prueba', pg_temp.v('sobre')::uuid, 1, 'wifi-00061');
  perform pg_temp.comprobar('y a partir de ahi, no', v->>'error' = 'limite');
end $$;
reset role;

-- 8. En el local.
set local role authenticated;
select pg_temp.soy(pg_temp.v('c')::uuid, 'web-otro@prueba.invalid');
select pg_temp.comprobar('otro negocio no lo toca', pg_temp.falla(format('select public.tienda_cerrar(%L, ''soltado'')', pg_temp.v('ap2')::jsonb->>'id')) <> 'no ha fallado');
select pg_temp.comprobar('ni lo ve', jsonb_array_length(public.tienda_panel()->'apartados') = 0);
select pg_temp.soy(pg_temp.v('e')::uuid, 'web-empleado@prueba.invalid');
select pg_temp.comprobar('el equipo ve quien viene y que quiere', public.tienda_panel()->'apartados' @> '[{"producto":"Sobre","nombre":"Lucas Prueba","telefono":"600100001","unidades":2,"origen":"club"}]');
select pg_temp.comprobar('y como esta lo que pidio', public.tienda_panel()->'apartados' @> '[{"producto":"Sobre","en_stock":12,"libres":10,"a_la_venta":true}]');
select pg_temp.comprobar('la campana lo dice', public.avisos_del_negocio()->'apartados' @> '[{"producto":"Sobre","nombre":"Lucas Prueba"}]' and (public.avisos_del_negocio()->'apartados'->0->>'unidades')::int >= 1);
select pg_temp.comprobar('se guarda un dia mas', (public.tienda_cerrar((pg_temp.v('ap2')::jsonb->>'id')::uuid, 'un_dia_mas')->>'hasta')::timestamptz > (pg_temp.v('ap2')::jsonb->>'hasta')::timestamptz);
select pg_temp.pon('cobro', public.crear_cobro_walkin(jsonb_build_array(jsonb_build_object('nombre', 'Sobre', 'precio_cents', 495, 'cantidad', 2, 'tipo', 'producto', 'ref_id', pg_temp.v('sobre'))), 'efectivo', 0, 0, null, pg_temp.v('lucas')::uuid)::text);
select pg_temp.comprobar('vendido, con su cobro', public.tienda_cerrar((pg_temp.v('ap2')::jsonb->>'id')::uuid, 'vendido', pg_temp.v('cobro')::uuid)->>'estado' = 'vendido');
select pg_temp.comprobar('el mismo cobro otra vez contesta lo mismo', public.tienda_cerrar((pg_temp.v('ap2')::jsonb->>'id')::uuid, 'vendido', pg_temp.v('cobro')::uuid)->>'estado' = 'vendido');
select pg_temp.comprobar('no se vende dos veces', public.tienda_cerrar((pg_temp.v('ap2')::jsonb->>'id')::uuid, 'vendido')->>'error' = 'cerrado');
select pg_temp.comprobar('el stock baja solo una vez', (select unidades from public.inventario where producto_id = pg_temp.v('sobre')::uuid) = 10);
reset role;
set constraints all immediate; set constraints all deferred;
select pg_temp.comprobar('y da sus fichas de tienda', (select saldo from public.club_socios where cliente_id = pg_temp.v('lucas')::uuid) = 49);

-- 9. Lo de guardar hasta el cierre, con un sabado y con un dia cerrado por medio.
do $$
declare v timestamptz; d date;
begin
  v := public.tienda_hasta(pg_temp.v('na'), 1);
  d := (v at time zone 'Europe/Madrid')::date;
  perform pg_temp.comprobar('nunca caduca un domingo', extract(isodow from d) <> 7);
  perform pg_temp.comprobar('caduca a la hora de cerrar', to_char(v at time zone 'Europe/Madrid', 'HH24:MI') = case when extract(isodow from d) = 6 then '14:00' else '21:00' end);
  insert into public.cierres_negocio (negocio_id, fecha) values (pg_temp.v('na'), d);
  perform pg_temp.comprobar('un festivo se salta', (public.tienda_hasta(pg_temp.v('na'), 1) at time zone 'Europe/Madrid')::date > d);
  -- «Un dia mas»: se cuenta desde el dia en que caducaba.
  perform pg_temp.comprobar('de un viernes a un sabado', public.tienda_hasta(pg_temp.v('na'), 1, '2027-01-15 21:00 Europe/Madrid') = '2027-01-16 14:00 Europe/Madrid');
  perform pg_temp.comprobar('de un sabado al lunes', public.tienda_hasta(pg_temp.v('na'), 1, '2027-01-16 14:00 Europe/Madrid') = '2027-01-18 21:00 Europe/Madrid');
  update public.negocio_horarios set apertura = '18:00', cierre = '02:00' where negocio_id = pg_temp.v('na') and dia_semana = 4;
  perform pg_temp.comprobar('quien cierra a las dos cierra al dia siguiente', public.tienda_hasta(pg_temp.v('na'), 1, '2027-01-14 12:00 Europe/Madrid') = '2027-01-16 02:00 Europe/Madrid');
  update public.negocio_horarios set cierre = '00:00' where negocio_id = pg_temp.v('na') and dia_semana = 4;
  perform pg_temp.comprobar('y a medianoche, tambien', public.tienda_hasta(pg_temp.v('na'), 1, '2027-01-14 12:00 Europe/Madrid') = '2027-01-16 00:00 Europe/Madrid');
  insert into public.tienda_apartados (negocio_id, producto_id, producto, precio_cents, nombre, codigo, caduca_en) values
    (pg_temp.v('na'), pg_temp.v('sobre')::uuid, 'Sobre', 495, 'De Noche', 'NNNN', '2027-01-16 00:00 Europe/Madrid'),
    (pg_temp.v('na'), pg_temp.v('sobre')::uuid, 'Sobre', 495, 'De Sabado', 'SSSS', '2027-01-16 14:00 Europe/Madrid');
end $$;
set local role authenticated;
select pg_temp.soy(pg_temp.v('a')::uuid, 'web-duena@prueba.invalid');
select pg_temp.comprobar('un dia mas a lo del sabado, hasta el lunes', (public.tienda_cerrar((select (x->>'id')::uuid from jsonb_array_elements(public.tienda_panel()->'apartados') x where x->>'codigo' = 'SSSS'), 'un_dia_mas')->>'hasta')::timestamptz = '2027-01-18 21:00 Europe/Madrid');
select pg_temp.comprobar('y a lo del viernes a medianoche, hasta el sabado', (public.tienda_cerrar((select (x->>'id')::uuid from jsonb_array_elements(public.tienda_panel()->'apartados') x where x->>'codigo' = 'NNNN'), 'un_dia_mas')->>'hasta')::timestamptz = '2027-01-16 14:00 Europe/Madrid');
reset role;
delete from public.tienda_apartados where negocio_id = pg_temp.v('na') and codigo in ('NNNN', 'SSSS');
do $$
begin
  delete from public.negocio_horarios where negocio_id = pg_temp.v('na');
  perform pg_temp.comprobar('sin horario puesto, un dia de reloj', public.tienda_hasta(pg_temp.v('na'), 1) between now() + interval '23 hours' and now() + interval '25 hours');
end $$;

-- 10. Caducar, borrar datos, fusionar y exportar.
insert into public.tienda_apartados (negocio_id, producto_id, producto, precio_cents, nombre, telefono, codigo, caduca_en, creado_en) values
  (pg_temp.v('na'), pg_temp.v('carta')::uuid, 'Carta rara', 1250, 'Viejo Uno', '600500500', 'AAAA', now() - interval '2 hours', now() - interval '1 day'),
  (pg_temp.v('na'), pg_temp.v('carta')::uuid, 'Carta rara', 1250, 'Viejo Dos', '600500501', 'BBBB', now() - interval '31 days', now() - interval '33 days');
insert into public.tienda_apartados (negocio_id, producto, precio_cents, nombre, telefono, cliente_id, codigo, caduca_en) values
  (pg_temp.v('na'), 'Sobre', 495, 'Lucas Repetido', '600100011', pg_temp.v('lucas2')::uuid, 'CCCC', now() + interval '1 day');
select pg_temp.comprobar('lo caducado deja sitio sin esperar a nadie', public.tienda_queda(pg_temp.v('carta')::uuid) = 1);
insert into public.tienda_apartados (negocio_id, producto_id, producto, precio_cents, nombre, telefono, codigo, caduca_en) values
  (pg_temp.v('na'), pg_temp.v('carta')::uuid, 'Carta rara', 1250, 'Llego Antes', '600500502', 'DDDD', now() + interval '1 day');
set local role authenticated;
select pg_temp.soy(pg_temp.v('a')::uuid, 'web-duena@prueba.invalid');
select pg_temp.comprobar('un dia mas a lo caducado, solo si sigue ahi', public.tienda_cerrar((select (x->>'id')::uuid from jsonb_array_elements(public.tienda_panel()->'ultimos') x where x->>'codigo' = 'AAAA'), 'un_dia_mas')->>'error' = 'agotado');
reset role;
update public.tienda_apartados set estado = 'soltado' where codigo = 'DDDD' and negocio_id = pg_temp.v('na');
set local role authenticated;
select pg_temp.comprobar('libre otra vez, se guarda', (public.tienda_cerrar((select (x->>'id')::uuid from jsonb_array_elements(public.tienda_panel()->'ultimos') x where x->>'codigo' = 'AAAA'), 'un_dia_mas')->>'hasta')::timestamptz > now());
reset role;
update public.tienda_apartados set estado = 'apartado', caduca_en = now() - interval '2 hours' where codigo = 'AAAA' and negocio_id = pg_temp.v('na');
select public.retencion_tecnica();
select pg_temp.comprobar('al mes se va el nombre y el movil', (select nombre is null and telefono is null and estado = 'caducado' from public.tienda_apartados where codigo = 'BBBB' and negocio_id = pg_temp.v('na')));
select pg_temp.comprobar('lo de hoy se queda', (select nombre = 'Viejo Uno' from public.tienda_apartados where codigo = 'AAAA' and negocio_id = pg_temp.v('na')));
set local role authenticated;
select pg_temp.soy(pg_temp.v('a')::uuid, 'web-duena@prueba.invalid');
select pg_temp.comprobar('uno que llega tarde se vende igual', public.tienda_cerrar((select (x->>'id')::uuid from jsonb_array_elements(public.tienda_panel()->'ultimos') x where x->>'codigo' = 'AAAA'), 'vendido')->>'estado' = 'vendido');
select pg_temp.comprobar('fusionar lleva sus apartados', public.fusionar_clientes(pg_temp.v('lucas')::uuid, pg_temp.v('lucas2')::uuid)->>'ok' = 'true');
select pg_temp.comprobar('quien pide sus datos se lleva tambien esto', jsonb_array_length(public.exportar_datos_cliente(pg_temp.v('lucas')::uuid)->'apartados') = 2);
reset role;
select pg_temp.comprobar('lo de la repetida es ya de la otra', (select cliente_id = pg_temp.v('lucas')::uuid from public.tienda_apartados where codigo = 'CCCC' and negocio_id = pg_temp.v('na')));
select public.anonimizar_cliente_datos(pg_temp.v('na'), pg_temp.v('lucas')::uuid);
select pg_temp.comprobar('y quien pide que se borren, tambien', not exists (select 1 from public.tienda_apartados where negocio_id = pg_temp.v('na') and (nombre like 'Lucas%' or telefono like '%600100001')));

-- 11. Se cierra: la cuenta que caduca y el plan que no lo incluye.
select set_config('mecha.identity_ctx', '1', true);
update public.profiles set plan = 'esencial' where negocio_id = pg_temp.v('na');
set local role anon;
select pg_temp.visita('203.0.113.5');
select pg_temp.comprobar('sin inventario en el plan no hay tienda', public.tienda_publica('web-prueba') is null and public.web_negocio('web-prueba')->'paginas'->>'tienda' is null);
reset role;
select pg_temp.comprobar('quedaba algo apartado', exists (select 1 from public.tienda_apartados where negocio_id = pg_temp.v('na') and estado = 'apartado' and caduca_en > now()));
set local role authenticated;
select pg_temp.soy(pg_temp.v('a')::uuid, 'web-duena@prueba.invalid');
select pg_temp.comprobar('y la campana no lleva a una pantalla que no se puede abrir', public.avisos_del_negocio()->'apartados' = '[]'::jsonb and not (public.tienda_panel()->>'viva')::boolean);
reset role;
update public.profiles set plan = 'free', suscripcion_estado = 'caducada', trial_ends_at = now() - interval '1 day' where negocio_id = pg_temp.v('na');
set local role anon;
select pg_temp.comprobar('con la cuenta caducada la portada no sale', public.web_negocio('web-prueba') is null);
reset role;

-- 12. La vigilancia lo conoce.
select set_config('request.jwt.claims', '{"role":"service_role"}', true) is not null;
select set_config('request.jwt.claim.role', 'service_role', true) is not null;
select pg_temp.comprobar('ninguna funcion sale como abierta sin querer', not exists (
  select 1 from public.vigilancia_bd() v where v.clave ~ '(tienda_|web_negocio|webs_propias|negocio_web|marca_negocio|staff_web|mi_marca|paginas_negocio)'));
select pg_temp.comprobar('ni en la superficie publica', not exists (
  select 1 from jsonb_array_elements(public.vigilancia_bd_superficie_anon()) h where h::text ~ '(tienda_|web_negocio|webs_propias|red_buscar|red_avisame)'));
select pg_temp.comprobar('la baja de un negocio conoce sus tablas', not exists (
  select 1 from jsonb_array_elements(public.vigilancia_bd_baja_salon()) h where h::text ~ '(tienda_|negocio_web)'));

do $$ begin raise notice 'TODO BIEN'; end $$;
rollback;
