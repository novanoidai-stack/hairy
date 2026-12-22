-- Prueba de la red a domicilio (20261222160000), de punta a punta y con los permisos de verdad.
--
-- Solo sobre la copia restaurada, nunca sobre produccion:
--   CONSERVAR_CONTENEDOR=1 node scripts/restaurar-bd-prueba.mjs
--   podman exec -i mecha-restauracion-prueba psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 \
--     < supabase/tests/red_a_domicilio.sql
-- Todo va en una transaccion que se deshace. Si algo no cuadra, para con el texto de lo que esperaba.

begin;
set local client_min_messages = notice;

create function pg_temp.comprobar(p_que text, p_ok boolean) returns void language plpgsql as $$
begin
  if p_ok is not true then raise exception 'FALLA: %', p_que; end if;
  raise notice 'ok  %', p_que;
end $$;

-- Hace de una persona con sesion, de la clave publica o de nadie (dueno de la base).
create function pg_temp.soy(p_id uuid, p_email text default null) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', case when p_id is null then '' else
    json_build_object('sub', p_id, 'role', 'authenticated', 'email', p_email)::text end, true);
  perform set_config('request.jwt.claim.sub', coalesce(p_id::text, ''), true);
end $$;

-- Lo que devuelve una llamada que tiene que fallar.
create function pg_temp.falla(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return 'no ha fallado';
exception when others then return sqlerrm;
end $$;

create temp table t(clave text primary key, valor text);
grant all on t to public;

-- La copia trae las redes que ya haya de verdad: aqui se parte de ninguna.
delete from public.red_avisos; delete from public.red_cuotas; delete from public.red_reservas;
delete from public.red_barberos; delete from public.red_certificadores;

-- 1. Dos cuentas nuevas: la barberia y un barbero. El alta es la de siempre (handle_new_user).
do $$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
    (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'red-barberia@prueba.invalid', '{"salon":"Barberia Prueba","nombre":"Ana"}', now(), now()),
    (b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'red-barbero@prueba.invalid', '{"salon":"Dani Prueba","nombre":"Dani"}', now(), now()),
    (c, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'red-otro@prueba.invalid', '{"salon":"Otro Prueba","nombre":"Otro"}', now(), now());
  insert into t values ('a', a), ('b', b), ('c', c),
    ('na', (select negocio_id from public.profiles where id = a)),
    ('nb', (select negocio_id from public.profiles where id = b)),
    ('nc', (select negocio_id from public.profiles where id = c));
  perform pg_temp.comprobar('las cuentas nacen en prueba', (select count(*) = 3 from public.profiles where id in (a, b, c) and suscripcion_estado = 'prueba'));
end $$;

-- 2. Con la red apagada no hay nada: ni para quien busca ni para quien tiene cuenta.
set local role anon;
select pg_temp.soy(null);
select pg_temp.comprobar('sin red, la pagina sale vacia', public.red_buscar() = '{"redes": [], "codigos": []}'::jsonb);
select pg_temp.comprobar('sin red, no se guarda ningun telefono', public.red_avisame('28021', '612345678', true)->>'error' = 'cerrada');
select pg_temp.comprobar('anon no llega al panel', pg_temp.falla('select public.red_panel()') like '%permission denied%');
select pg_temp.comprobar('anon no lee las tablas', pg_temp.falla('select count(*) from public.red_barberos') like '%permission denied%');
reset role;

set local role authenticated;
select pg_temp.soy((select valor from t where clave = 'b')::uuid);
select pg_temp.comprobar('un negocio cualquiera no ve la red', public.red_resumen()->>'papel' is null);
select pg_temp.comprobar('un negocio cualquiera no la puede encender', pg_temp.falla(format('select public.staff_red(%L, true)', (select valor from t where clave = 'nb'))) = 'not_authorized');
select pg_temp.comprobar('ni leer las tablas con su sesion', pg_temp.falla('select count(*) from public.red_certificadores') like '%permission denied%');
reset role;

-- 3. El staff enciende la red de la barberia.
insert into public.staff (email) values ('red-staff@prueba.invalid') on conflict do nothing;
set local role authenticated;
select pg_temp.soy(gen_random_uuid(), 'red-staff@prueba.invalid');
select pg_temp.comprobar('el staff la enciende', jsonb_array_length(public.staff_red((select valor from t where clave = 'na'), true)) = 1);
select pg_temp.comprobar('la demo no puede dar sellos', pg_temp.falla('select public.staff_red(''demo_salon_001'', true)') = 'sin_negocio');
reset role;
select pg_temp.comprobar('a la barberia no se le acaba la prueba', (select suscripcion_estado = 'exenta' from public.profiles where id = (select valor from t where clave = 'a')::uuid));

-- 4. El barbero pide entrar.
set local role authenticated;
select pg_temp.soy((select valor from t where clave = 'b')::uuid);
select pg_temp.comprobar('ve la red abierta', public.red_panel()->'redes'->0->>'nombre' = 'Barberia Prueba');
select pg_temp.comprobar('no puede pedir a quien no da sellos', pg_temp.falla(format('select public.red_barbero(''pedir'', %L)', (select valor from t where clave = 'nc'))) = 'red_cerrada');
select pg_temp.comprobar('pide entrar', public.red_barbero('pedir', (select valor from t where clave = 'na'))->>'estado' = 'pedido');
select pg_temp.comprobar('no puede pedirlo dos veces', pg_temp.falla(format('select public.red_barbero(''pedir'', %L)', (select valor from t where clave = 'na'))) = 'red_ya_estas');
select pg_temp.comprobar('no puede pedir la prueba sin que le acepten', pg_temp.falla('select public.red_barbero(''prueba'')') = 'red_no_toca');
select pg_temp.comprobar('no puede darse el sello', pg_temp.falla(format('select public.red_barberia(''sello'', %L, null, true)', (select valor from t where clave = 'nb'))) = 'red_no_das_sello');
reset role;
select pg_temp.comprobar('pedir no regala nada: sigue en prueba', (select suscripcion_estado = 'prueba' from public.profiles where id = (select valor from t where clave = 'b')::uuid));

-- 5. La barberia lo acepta y, con todo visto, le da el sello.
set local role authenticated;
select pg_temp.soy((select valor from t where clave = 'a')::uuid);
select pg_temp.comprobar('la barberia sabe que hay alguien esperando', public.red_resumen() = '{"papel": "barberia", "esperan": 1}'::jsonb);
select pg_temp.comprobar('no toca a quien no esta en su red', pg_temp.falla(format('select public.red_barberia(''aceptar'', %L)', (select valor from t where clave = 'nc'))) = 'red_no_es_tuyo');
select pg_temp.comprobar('lo acepta', public.red_barberia('aceptar', (select valor from t where clave = 'nb'))->'barberos'->0->>'estado' = 'formacion');
select pg_temp.comprobar('sin comprobar papeles no hay sello', pg_temp.falla(format('select public.red_barberia(''sello'', %L)', (select valor from t where clave = 'nb'))) = 'red_sin_comprobar');
select pg_temp.comprobar('le da el sello', public.red_barberia('sello', (select valor from t where clave = 'nb'), null, true)->'barberos'->0->>'estado' = 'con_sello');
select pg_temp.comprobar('el panel dice que le falta para salir',
  public.red_panel()->'barberos'->0->'falta' @> '["portal","domicilio","zona","servicio","horario"]'::jsonb);
reset role;
select pg_temp.comprobar('su cuenta va incluida', (select suscripcion_estado = 'exenta' and plan = 'estudio' from public.profiles where id = (select valor from t where clave = 'b')::uuid));
select pg_temp.comprobar('y es para una persona', public.limite_negocio((select valor from t where clave = 'nb'), 'profesionales') = 1);

-- 6. El barbero prepara su portal: servicio, horario, domicilio y codigos.
do $$
declare
  nb text := (select valor from t where clave = 'nb');
  v_prof uuid; v_serv uuid; v_color uuid;
begin
  insert into public.profesionales (negocio_id, nombre, color, activo) values (nb, 'Dani', '#D83A00', true) returning id into v_prof;
  insert into public.servicios (negocio_id, nombre, precio, duracion_activa_min, activo, reservable_online) values (nb, 'Corte', 25, 30, true, true) returning id into v_serv;
  insert into public.servicios (negocio_id, nombre, precio, duracion_activa_min, activo, reservable_online) values (nb, 'Tinte completo', 12, 60, true, true) returning id into v_color;
  insert into public.horarios_profesional (profesional_id, dia_semana, hora_inicio, hora_fin)
    select v_prof, d, '09:00', '20:00' from generate_series(0, 6) d;
  -- Sin captcha: aqui no hay navegador que lo resuelva. Con el puesto, la reserva se niega como siempre.
  insert into public.negocio_portal (negocio_id, slug, nombre_publico, portal_activo, captcha_activo) values (nb, 'dani-prueba-red', 'Dani Prueba', true, false);
  insert into public.negocio_config (negocio_id, config) values (nb, jsonb_build_object(
    'modulos', jsonb_build_object('domicilio', true), 'domicilioEnPortal', true, 'domicilioIdaMin', 15, 'domicilioVueltaMin', 15,
    'domicilioTarifa', 5, 'domicilioCodigosPostales', jsonb_build_array('28021', '28041'), 'domicilioSinServicios', jsonb_build_array(v_color)))
    on conflict (negocio_id) do update set config = excluded.config;
  insert into t values ('prof', v_prof), ('serv', v_serv);
  perform pg_temp.comprobar('ya no le falta nada', cardinality(public.red_falta(nb)) = 0);
end $$;

-- 7. Quien busca. Sin cuenta.
set local role anon;
select pg_temp.soy(null);
select pg_temp.comprobar('la pagina ensena a que codigos se va', public.red_buscar()->'codigos' = '["28021", "28041"]'::jsonb);
select pg_temp.comprobar('en su codigo sale', public.red_buscar('28021')->'barberos'->0->>'slug' = 'dani-prueba-red');
reset role;
select pg_temp.comprobar('y quien da el sello ya puede ofrecerlo en su web', (select public.paginas_negocio(v.certificador)->>'domicilio' = 'true' from public.red_a_la_vista() v limit 1));
set local role anon;
select pg_temp.comprobar('con su precio, su desplazamiento y su hueco',
  (select x->'servicios'->0->>'nombre' = 'Corte' and (x->'servicios'->0->>'precio')::numeric = 25 and (x->>'viaje')::numeric = 5 and x->>'hueco' is not null and x->>'sello' = 'Barberia Prueba'
     from (select public.red_buscar('28021')->'barberos'->0 as x) q));
select pg_temp.comprobar('lo que no se hace en casa no sale', jsonb_array_length(public.red_buscar('28021')->'barberos'->0->'servicios') = 1);
select pg_temp.comprobar('en otro codigo no sale nadie', public.red_buscar('03001')->'barberos' = '[]'::jsonb);
select pg_temp.comprobar('un codigo que no existe se dice', public.red_buscar('99999')->>'error' = 'cp');
select pg_temp.comprobar('no se escapa ningun identificador interno', public.red_buscar('28021')::text not like '%' || (select valor from t where clave = 'nb') || '%');
select pg_temp.comprobar('sin permiso no se guarda el telefono', public.red_avisame('03001', '612345678', false)->>'error' = 'permiso');
select pg_temp.comprobar('con permiso, si', public.red_avisame('03001', '612 345 678', true) = '{"ok": true}'::jsonb);
select pg_temp.comprobar('y no se repite', public.red_avisame('03001', '+34612345678', true) = '{"ok": true}'::jsonb);
reset role;
select pg_temp.comprobar('un solo aviso guardado', (select count(*) = 1 from public.red_avisos));

-- 8. Reservar por la red, y por el enlace propio del barbero.
do $$
declare
  v_hueco timestamptz; v_res jsonb; i int;
  v_prof uuid := (select valor from t where clave = 'prof'); v_serv uuid := (select valor from t where clave = 'serv');
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  -- Un cliente suyo de antes: aunque venga por la red, no lo ha traido la red.
  insert into public.clientes (negocio_id, nombre, telefono) values ((select valor from t where clave = 'nb'), 'Cliente de siempre', '600000001');
  for i in 1..4 loop
    v_hueco := (public.red_buscar('28021')->'barberos'->0->>'hueco')::timestamptz;
    v_res := public.crear_cita_publica_red('dani-prueba-red', array[v_serv], v_prof, v_hueco, 'Cliente ' || i, '60000000' || i, 'Calle de prueba 1', '28021');
    insert into t values ('cita' || i, v_res->>'cita_id');
  end loop;
  perform pg_temp.comprobar('las cuatro reservas quedan apuntadas', (select count(*) = 4 from public.red_reservas));
  perform pg_temp.comprobar('a domicilio y con su tarifa', (select bool_and(domicilio) and sum(domicilio_tarifa) = 20 from public.citas where negocio_id = (select valor from t where clave = 'nb')));
  perform pg_temp.comprobar('el cliente de siempre no cuenta', (select not de_la_red from public.red_reservas where cita_id = (select valor from t where clave = 'cita1')::uuid));
  perform pg_temp.comprobar('los nuevos si', (select count(*) = 3 from public.red_reservas where de_la_red));
end $$;

-- 9. La cuota: empieza con el tercer cliente atendido, ni antes ni con citas canceladas.
do $$
declare nb text := (select valor from t where clave = 'nb'); q record;
begin
  select * into q from public.red_cuota_estado(nb);
  perform pg_temp.comprobar('con las citas por hacer no debe nada', q.estado = 'gratis' and q.clientes = 0);
  set local session_replication_role = replica;
  update public.citas set inicio = inicio - interval '20 days', fin = fin - interval '20 days', estado = 'completada' where negocio_id = nb;
  update public.citas set estado = 'cancelada' where id = (select valor from t where clave = 'cita2')::uuid;
  set local session_replication_role = origin;
  select * into q from public.red_cuota_estado(nb);
  perform pg_temp.comprobar('una cancelada no cuenta, pero se ve', q.clientes = 2 and q.fallidas = 1 and q.estado = 'gratis');
  set local session_replication_role = replica;
  update public.citas set estado = 'completada' where id = (select valor from t where clave = 'cita2')::uuid;
  set local session_replication_role = origin;
  select * into q from public.red_cuota_estado(nb);
  perform pg_temp.comprobar('con tres, ya toca', q.clientes = 3 and q.estado = 'toca' and q.empieza < current_date);
end $$;

set local role authenticated;
select pg_temp.soy((select valor from t where clave = 'a')::uuid);
select pg_temp.comprobar('que toque no le quita de la lista', (public.red_panel()->'barberos'->0->>'sale')::boolean);
select pg_temp.comprobar('la barberia apunta que paga', public.red_barberia('paga', (select valor from t where clave = 'nb'))->'red'->>'pagan_cents' = '2900');
select pg_temp.comprobar('apuntarlo dos veces no cobra dos', public.red_barberia('paga', (select valor from t where clave = 'nb'))->'red'->>'pagan' = '1');
select pg_temp.comprobar('cambia la cuota', public.red_ajustes('{"cuota_cents": 3500, "enlace_pago": "https://pagos.invalid/abc"}')->'red'->>'pagan_cents' = '3500');
select pg_temp.comprobar('un enlace que no es https no entra', pg_temp.falla('select public.red_ajustes(''{"enlace_pago": "javascript:alert(1)"}'')') = 'red_dato');
select pg_temp.comprobar('la barberia no puede cambiar su parte', (public.red_ajustes('{"mecha_pct": 90, "max_barberos": 900}')->'red'->>'max_barberos') = '30');
select pg_temp.comprobar('marca que no paga', public.red_barberia('no_paga', (select valor from t where clave = 'nb'))->'barberos'->0->'cuota'->>'estado' = 'sin_pagar');
select pg_temp.comprobar('los primeros quince dias sigue saliendo', (public.red_panel()->'barberos'->0->>'sale')::boolean);
select pg_temp.comprobar('ve el telefono de quien espera', public.red_panel()->'avisos'->0->>'telefono' = '612345678');
select pg_temp.comprobar('no ve a los clientes del barbero', public.red_panel()::text not like '%Cliente %' and public.red_panel()::text not like '%60000000%');
reset role;
select pg_temp.comprobar('los periodos guardan lo que valia cada uno', (select array_agg(cuota_cents order by id) = array[2900, 3500] and bool_and(hasta is not null) from public.red_cuotas));
update public.red_barberos set sin_pagar_desde = current_date - 15 where negocio_id = (select valor from t where clave = 'nb');
select pg_temp.comprobar('a los quince dias deja de salir', not exists (select 1 from public.red_a_la_vista()));

-- 10. El reparto: cambia el dia que lo cambie el staff, y lo anterior se queda como estaba.
set local role authenticated;
select pg_temp.soy((select valor from t where clave = 'a')::uuid);
select public.red_barberia('paga', (select valor from t where clave = 'nb')) is not null;
select pg_temp.soy(gen_random_uuid(), 'red-staff@prueba.invalid');
select pg_temp.comprobar('el staff fija la parte de Mecha', public.staff_red((select valor from t where clave = 'na'), true, 25)->0->>'mecha_pct' = '25');
reset role;
select pg_temp.comprobar('solo cuenta desde ese dia', (select array_agg(mecha_pct::int order by id) = array[0, 0, 0, 25] and count(*) filter (where hasta is null) = 1 from public.red_cuotas));

-- 11. Quitar el sello: sale de la lista, se le dice por que y conserva lo suyo.
set local role authenticated;
select pg_temp.soy((select valor from t where clave = 'a')::uuid);
select pg_temp.comprobar('sin motivo no se quita', pg_temp.falla(format('select public.red_barberia(''quitar'', %L)', (select valor from t where clave = 'nb'))) = 'red_sin_motivo');
select pg_temp.comprobar('se quita con motivo', public.red_barberia('quitar', (select valor from t where clave = 'nb'), 'Dos quejas por llegar tarde')->'barberos'->0->>'estado' = 'retirado');
select pg_temp.soy((select valor from t where clave = 'b')::uuid);
select pg_temp.comprobar('el barbero lee el motivo', public.red_panel()->>'motivo' = 'Dos quejas por llegar tarde');
reset role;
select pg_temp.comprobar('vuelve a tener 30 dias', (select suscripcion_estado = 'prueba' and trial_ends_at > now() + interval '29 days' from public.profiles where id = (select valor from t where clave = 'b')::uuid));
select pg_temp.comprobar('y su equipo deja de estar limitado', public.limite_negocio((select valor from t where clave = 'nb'), 'profesionales') = 15);
select pg_temp.comprobar('no pierde ni citas ni clientes', (select count(*) = 4 from public.citas where negocio_id = (select valor from t where clave = 'nb')) and (select count(*) = 4 from public.clientes where negocio_id = (select valor from t where clave = 'nb')));
select pg_temp.comprobar('no queda ninguna cuota abierta', not exists (select 1 from public.red_cuotas where hasta is null));
select pg_temp.comprobar('queda apuntado quien dio y quito el sello', (select count(*) = 2 from public.eventos_negocio where negocio_id = (select valor from t where clave = 'nb') and tipo like 'red_sello%'));
-- Una cita por el enlace de la red cuando ya no esta en ella: se reserva, y no se apunta.
do $$
declare v_res jsonb; v_hueco timestamptz;
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  select min(s.slot) into v_hueco from public.slots_portal((select valor from t where clave = 'nb'), array[(select valor from t where clave = 'serv')::uuid], current_date + 2, current_date + 2, null, true, 15, 15, null) s;
  v_res := public.crear_cita_publica_red('dani-prueba-red', array[(select valor from t where clave = 'serv')::uuid], (select valor from t where clave = 'prof')::uuid, v_hueco, 'Otro mas', '600000009', 'Calle de prueba 2', '28021');
  perform pg_temp.comprobar('sin sello se reserva igual, sin apuntarla a la red', v_res->>'cita_id' is not null and (select count(*) = 4 from public.red_reservas));
end $$;

-- 12. Irse, y la baja de cada uno.
set local role authenticated;
select pg_temp.soy((select valor from t where clave = 'b')::uuid);
select pg_temp.comprobar('puede volver a pedirlo', public.red_barbero('pedir', (select valor from t where clave = 'na'))->>'estado' = 'pedido');
select pg_temp.soy((select valor from t where clave = 'a')::uuid);
select public.red_barberia('sello', (select valor from t where clave = 'nb'), null, true) is not null;
select pg_temp.soy((select valor from t where clave = 'b')::uuid);
select pg_temp.comprobar('se va cuando quiere', public.red_barbero('salir')->>'papel' is null);
reset role;
select pg_temp.comprobar('al irse deja de ir incluido', (select suscripcion_estado = 'prueba' from public.profiles where id = (select valor from t where clave = 'b')::uuid));
set local role authenticated;
select public.red_barbero('pedir', (select valor from t where clave = 'na')) is not null;
select pg_temp.soy((select valor from t where clave = 'a')::uuid);
select public.red_barberia('aceptar', (select valor from t where clave = 'nb')) is not null;
select pg_temp.comprobar('la barberia tambien puede salir con su equipo', (public.red_barberia('salir_yo')->'red'->>'propia')::boolean);
reset role;
select pg_temp.soy(null);
select pg_temp.comprobar('y no se cobra a si misma', (select estado = 'sin_cuota' from public.red_cuota_estado((select valor from t where clave = 'na'))));
delete from public.red_certificadores where negocio_id = (select valor from t where clave = 'na');
select pg_temp.comprobar('si se borra la barberia, el barbero no se queda incluido para siempre', (select suscripcion_estado = 'prueba' from public.profiles where id = (select valor from t where clave = 'b')::uuid)
  and not exists (select 1 from public.red_barberos) and not exists (select 1 from public.red_avisos));
select pg_temp.comprobar('la vigilancia conoce las tres funciones publicas', not exists (
  select 1 from jsonb_array_elements(public.vigilancia_bd_superficie_anon()) h where h->>'funcion' in ('red_buscar', 'red_avisame', 'crear_cita_publica_red')));
select pg_temp.comprobar('y la baja de un salon conoce las cinco tablas', (select count(*) = 5 from public.baja_salon_clasificacion() where tabla like 'red\_%'));
select 'TODO BIEN';
rollback;
