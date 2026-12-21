-- Domicilio: precio y trayecto por zona (21 dic 2026)
--
-- Hasta hoy ir a domicilio costaba lo mismo y tardaba lo mismo a cualquier codigo postal. Un salon
-- puede apuntar ahora zonas en negocio_config.config.domicilioZonas:
--   [{ "nombre": "Centro", "codigos": ["28013", "28014"], "tarifa": 8, "ida": 25, "vuelta": 25 }]
-- Un codigo postal de una zona usa su precio y su trayecto (manda la primera que lo tenga) y siempre
-- se atiende, aunque «Donde vas» no lo nombre. Uno sin zona sigue con lo general, como antes.
--
-- * config_domicilio() devuelve tambien las zonas, ya limpias. Sigue siendo el unico que lee la config.
-- * viaje_domicilio(negocio, cp): si se llega, cuanto cuesta y cuanto se tarda. Sin codigo postal (un
--   portal en cache que aun no lo manda) devuelve lo general.
-- * portal_dias_domicilio y disponibilidad_publica_domicilio reciben p_codigo_postal (por defecto
--   null): las horas dependen del trayecto. Se BORRA la firma vieja en vez de dejar dos: dos firmas
--   con los mismos nombres de parametro dan PGRST203. Las llamadas viejas siguen casando por el defecto.
-- * crear_cita_publica_domicilio guarda el precio y el trayecto de la zona, y pasa el codigo postal a
--   validar_reserva por la transaccion (mecha.reserva_a_domicilio_cp), igual que ya pasaba el «es a
--   domicilio».
-- * portal_info publica el precio de cada zona, no su trayecto.
--
-- Los cuerpos salen de 20261221120000 (desplegada hoy); solo cambia lo que se ve arriba.

begin;

-- ---------------------------------------------------------------------------
-- 1. La configuracion, con las zonas
-- ---------------------------------------------------------------------------

drop function if exists public.config_domicilio(text);

create function public.config_domicilio(p_negocio_id text)
returns table(activo boolean, en_portal boolean, ida integer, vuelta integer, tarifa numeric,
              codigos text[], solo_salon uuid[], solo_domicilio uuid[], sin_servicios uuid[], zonas jsonb)
language sql
stable
set search_path to 'public'
as $function$
  with c as (
    select coalesce((select n.config from public.negocio_config n where n.negocio_id = p_negocio_id), '{}'::jsonb) as j
  ),
  m as (
    select j, coalesce(j->'modulos'->>'domicilio', 'false') = 'true' as activo from c
  ),
  g as (
    select m.j, m.activo,
      case when j->>'domicilioIdaMin' ~ '^[0-9]{1,3}$' then least((j->>'domicilioIdaMin')::int, 240) else 20 end as ida,
      case when j->>'domicilioVueltaMin' ~ '^[0-9]{1,3}$' then least((j->>'domicilioVueltaMin')::int, 240) else 20 end as vuelta,
      case when j->>'domicilioTarifa' ~ '^[0-9]{1,4}(\.[0-9]{1,2})?$' then least((j->>'domicilioTarifa')::numeric, 1000) else 0 end as tarifa
    from m
  ),
  -- Solo los que existen y siguen en este salon: un id viejo o ajeno no cuenta.
  equipo as (
    select pr.id, e.value as donde
      from m
     cross join lateral jsonb_each_text(
             case when jsonb_typeof(m.j->'domicilioEquipo') = 'object' then m.j->'domicilioEquipo' else '{}'::jsonb end) e
      join public.profesionales pr
        on e.key ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       and pr.id = e.key::uuid and pr.negocio_id = p_negocio_id and pr.activo = true
     where m.activo
  )
  select
    g.activo,
    coalesce(g.j->>'domicilioEnPortal', 'false') = 'true',
    g.ida,
    g.vuelta,
    g.tarifa,
    array(
      select distinct upper(regexp_replace(x, '\s', '', 'g'))
        from jsonb_array_elements_text(
               case when jsonb_typeof(g.j->'domicilioCodigosPostales') = 'array' then g.j->'domicilioCodigosPostales' else '[]'::jsonb end) x
       where regexp_replace(x, '\s', '', 'g') <> ''),
    array(select e.id from equipo e where e.donde = 'salon'),
    array(select e.id from equipo e where e.donde = 'domicilio'),
    array(
      select s.id
        from jsonb_array_elements_text(
               case when g.activo and jsonb_typeof(g.j->'domicilioSinServicios') = 'array' then g.j->'domicilioSinServicios' else '[]'::jsonb end) x
        join public.servicios s
          on x ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         and s.id = x::uuid and s.negocio_id = p_negocio_id),
    -- Zonas en el orden en que las puso el salon; sin codigos no son zona. Lo que no se apunta en una
    -- zona es lo general.
    coalesce((
      select jsonb_agg(jsonb_build_object(
               'nombre', left(btrim(coalesce(z.z->>'nombre', '')), 40),
               'codigos', to_jsonb(cp.lista),
               'tarifa', case when z.z->>'tarifa' ~ '^[0-9]{1,4}(\.[0-9]{1,2})?$' then least((z.z->>'tarifa')::numeric, 1000) else g.tarifa end,
               'ida', case when z.z->>'ida' ~ '^[0-9]{1,3}$' then least((z.z->>'ida')::int, 240) else g.ida end,
               'vuelta', case when z.z->>'vuelta' ~ '^[0-9]{1,3}$' then least((z.z->>'vuelta')::int, 240) else g.vuelta end
             ) order by z.ord)
        from jsonb_array_elements(
               case when jsonb_typeof(g.j->'domicilioZonas') = 'array' then g.j->'domicilioZonas' else '[]'::jsonb end
             ) with ordinality z(z, ord)
       cross join lateral (
         select array(
           select distinct upper(regexp_replace(x, '\s', '', 'g'))
             from jsonb_array_elements_text(
                    case when jsonb_typeof(z.z->'codigos') = 'array' then z.z->'codigos' else '[]'::jsonb end) x
            where regexp_replace(x, '\s', '', 'g') <> '') as lista
       ) cp
       where jsonb_typeof(z.z) = 'object' and cardinality(cp.lista) > 0
    ), '[]'::jsonb)
  from g;
$function$;

comment on function public.config_domicilio(text) is
  'Domicilio de un salon: modulo encendido, si se reserva desde el portal, trayecto y tarifa generales, codigos postales, quien solo atiende en el salon, quien solo va a domicilio, que servicios no se hacen en casa y zonas con su propio precio y trayecto. Con el modulo apagado las tres listas de equipo y servicios van vacias.';

-- Interna: la leen las RPC del portal (definer) y validar_reserva.
revoke all on function public.config_domicilio(text) from public, anon, authenticated;
grant execute on function public.config_domicilio(text) to service_role;


-- ---------------------------------------------------------------------------
-- 2. Lo que cuesta ir a un codigo postal
-- ---------------------------------------------------------------------------

create function public.viaje_domicilio(p_negocio_id text, p_codigo_postal text)
returns table(llega boolean, tarifa numeric, ida integer, vuelta integer)
language sql
stable
set search_path to 'public'
as $function$
  with d as (
    select * from public.config_domicilio(p_negocio_id)
  ),
  c as (
    select upper(regexp_replace(coalesce(p_codigo_postal, ''), '\s', '', 'g')) as cp
  ),
  z as (
    select (e.z->>'tarifa')::numeric as tarifa, (e.z->>'ida')::int as ida, (e.z->>'vuelta')::int as vuelta
      from d, c, jsonb_array_elements(d.zonas) with ordinality e(z, ord)
     where c.cp <> '' and e.z->'codigos' ? c.cp
     order by e.ord
     limit 1
  )
  select
    exists (select 1 from z) or c.cp = '' or cardinality(d.codigos) = 0 or c.cp = any (d.codigos),
    coalesce((select z.tarifa from z), d.tarifa),
    coalesce((select z.ida from z), d.ida),
    coalesce((select z.vuelta from z), d.vuelta)
  from d, c;
$function$;

comment on function public.viaje_domicilio(text, text) is
  'Ir a domicilio a un codigo postal: si se llega, la tarifa y el trayecto. Manda la primera zona que lo tenga; si ninguna, lo general (y solo se llega si «Donde vas» esta vacio o lo nombra). Sin codigo postal, lo general.';

-- Interna, como config_domicilio.
revoke all on function public.viaje_domicilio(text, text) from public, anon, authenticated;
grant execute on function public.viaje_domicilio(text, text) to service_role;


-- ---------------------------------------------------------------------------
-- 3. validar_reserva: el trayecto de una reserva del portal sale de su codigo postal
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.validar_reserva(p_negocio_id text, p_servicios uuid[], p_prof uuid, p_inicio timestamp with time zone, p_excluir uuid DEFAULT NULL::uuid, p_domicilio boolean DEFAULT NULL::boolean, p_ida integer DEFAULT NULL::integer, p_vuelta integer DEFAULT NULL::integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r record;
  w record;
  v_min_ant int;
  v_dia date;
  v_dom boolean := coalesce(p_domicilio, false);
  v_ida int := greatest(coalesce(p_ida, 0), 0);
  v_vuelta int := greatest(coalesce(p_vuelta, 0), 0);
  v_aprovecha boolean;
  v_salida timestamptz;
  v_cfg record;
  v_prof_antes uuid;
  v_viaje record;
begin
  select * into v_cfg from public.config_domicilio(p_negocio_id);

  -- Cambiar de hora una cita a domicilio desde el portal: su trayecto viaja con ella. Asi
  -- modificar_cita_publica_interna lo respeta sin tener que saber nada del domicilio.
  if p_domicilio is null and p_excluir is not null then
    select c.domicilio, c.traslado_antes_min, c.traslado_despues_min
      into v_dom, v_ida, v_vuelta
      from public.citas c
     where c.id = p_excluir and c.negocio_id = p_negocio_id;
    v_dom := coalesce(v_dom, false);
    v_ida := coalesce(v_ida, 0);
    v_vuelta := coalesce(v_vuelta, 0);
  end if;

  if p_excluir is not null then
    select c.profesional_id into v_prof_antes
      from public.citas c where c.id = p_excluir and c.negocio_id = p_negocio_id;
  end if;

  -- Una reserva a domicilio se crea a traves de crear_cita_publica, que no sabe del domicilio.
  -- crear_cita_publica_domicilio lo marca para esta transaccion, con el codigo postal: el trayecto
  -- depende de la zona.
  if p_domicilio is null and p_excluir is null
     and coalesce(current_setting('mecha.reserva_a_domicilio', true), '') = 'on' then
    select * into v_viaje
      from public.viaje_domicilio(p_negocio_id, current_setting('mecha.reserva_a_domicilio_cp', true));
    v_dom := true;
    v_ida := coalesce(v_viaje.ida, 0);
    v_vuelta := coalesce(v_viaje.vuelta, 0);
  end if;

  select * into r from public.reglas_reserva(p_negocio_id);
  v_aprovecha := r.aprovecha_reposo and not v_dom;
  v_dia := (p_inicio at time zone r.zona)::date;
  v_salida := p_inicio - make_interval(mins => v_ida);

  -- Comprobar y guardar tiene que ser atomico. Las cadenas no tienen candado en BD, y sin esto dos
  -- reservas simultaneas pasarian las dos.
  perform pg_advisory_xact_lock(hashtext('reserva:' || p_prof::text || ':' || v_dia::text));

  if exists (select 1 from public.cierres_negocio cn where cn.negocio_id = p_negocio_id and cn.fecha = v_dia) then
    raise exception 'El salon esta cerrado ese dia';
  end if;

  select greatest(coalesce(max(s.min_antelacion_min), 0), r.antelacion_min) into v_min_ant
    from public.servicios s where s.id = any (p_servicios);
  if v_salida < now() + make_interval(mins => v_min_ant) then
    raise exception 'Fuera de la antelacion minima';
  end if;
  if v_dia > (now() at time zone r.zona)::date + r.antelacion_max_dias then
    raise exception 'Todavia no se puede reservar con tanta antelacion';
  end if;
  if not r.mismo_dia and v_dia = (now() at time zone r.zona)::date then
    raise exception 'Este salon no admite reservas para el mismo dia';
  end if;

  -- Quien va a domicilio y quien no (con el modulo apagado, las listas llegan vacias). Al cambiar de
  -- hora una cita ya puesta solo cuenta si cambia de profesional: lo que el salon acepto en su dia
  -- no se le echa atras a quien la mueve.
  if p_excluir is null or p_prof is distinct from v_prof_antes then
    if v_dom and p_prof = any (v_cfg.solo_salon) then
      raise exception 'Ese profesional no hace citas a domicilio';
    end if;
    if not v_dom and p_prof = any (v_cfg.solo_domicilio) then
      raise exception 'Ese profesional no atiende en el salon';
    end if;
  end if;
  if v_dom and p_excluir is null and p_servicios && v_cfg.sin_servicios then
    raise exception 'Ese servicio no se hace a domicilio';
  end if;

  select * into w from public.ventanas_servicios(p_prof, p_servicios, v_aprovecha, r.margen_reposo_min);

  if not exists (
    select 1 from public.horarios_profesional h
     where h.profesional_id = p_prof
       and h.dia_semana = extract(dow from v_dia)::int
       and (v_salida at time zone r.zona)::date = v_dia
       and (v_salida at time zone r.zona)::time >= h.hora_inicio
       and ((p_inicio + make_interval(mins => w.total + v_vuelta)) at time zone r.zona)::time <= h.hora_fin
       and ((p_inicio + make_interval(mins => w.total + v_vuelta)) at time zone r.zona)::date = v_dia
  ) then
    raise exception 'Fuera del horario laboral';
  end if;

  if not public.hueco_libre(p_prof, v_salida, public.rangos_con_traslado(w.rangos, w.total, v_ida, v_vuelta),
                            w.total + v_ida + v_vuelta, v_aprovecha, r.margen_reposo_min, p_excluir) then
    raise exception 'El hueco ya esta ocupado';
  end if;

  if not public.recursos_libres(p_negocio_id, p_servicios, p_prof, p_inicio) then
    raise exception 'El hueco ya esta ocupado';
  end if;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 4. Dias y horas a domicilio: dependen del codigo postal
-- ---------------------------------------------------------------------------

drop function if exists public.portal_dias_domicilio(text, uuid[], uuid, integer);
drop function if exists public.disponibilidad_publica_domicilio(text, uuid[], date, uuid);

CREATE FUNCTION public.portal_dias_domicilio(p_slug text, p_servicio_ids uuid[], p_profesional_id uuid DEFAULT NULL::uuid, p_dias integer DEFAULT 21, p_codigo_postal text DEFAULT NULL::text)
 RETURNS TABLE(dia date)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  v_negocio text;
  v_hoy date;
  d record;
  v_viaje record;
begin
  select n.negocio_id into v_negocio from public.negocio_portal n where n.slug = p_slug and n.portal_activo = true;
  if v_negocio is null then return; end if;
  select * into d from public.config_domicilio(v_negocio);
  if not (d.activo and d.en_portal) then return; end if;
  select * into v_viaje from public.viaje_domicilio(v_negocio, p_codigo_postal);
  if not v_viaje.llega then return; end if;
  v_hoy := (now() at time zone public.zona_negocio(v_negocio))::date;

  return query
  select x from public.dias_con_hueco(v_negocio, p_servicio_ids, v_hoy,
                                      v_hoy + least(greatest(coalesce(p_dias, 21), 1), 120) - 1, p_profesional_id,
                                      true, v_viaje.ida, v_viaje.vuelta, null) x;
end;
$function$;

-- Publica a proposito (decision 2): la version a domicilio de portal_dias_disponibles_cadena. Saca el
-- negocio del slug, no acepta un negocio_id, solo lee; el trayecto lo pone el salon segun la zona.
revoke all on function public.portal_dias_domicilio(text, uuid[], uuid, integer, text) from public;
grant execute on function public.portal_dias_domicilio(text, uuid[], uuid, integer, text) to anon, authenticated, service_role;

CREATE FUNCTION public.disponibilidad_publica_domicilio(p_slug text, p_servicio_ids uuid[], p_fecha date, p_profesional_id uuid DEFAULT NULL::uuid, p_codigo_postal text DEFAULT NULL::text)
 RETURNS TABLE(profesional_id uuid, profesional_nombre text, slot timestamp with time zone, en_reposo boolean, reposo_disponible_min integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  v_negocio text;
  d record;
  v_viaje record;
begin
  select n.negocio_id into v_negocio from public.negocio_portal n where n.slug = p_slug and n.portal_activo = true;
  if v_negocio is null then return; end if;
  select * into d from public.config_domicilio(v_negocio);
  if not (d.activo and d.en_portal) then return; end if;
  select * into v_viaje from public.viaje_domicilio(v_negocio, p_codigo_postal);
  if not v_viaje.llega then return; end if;

  -- A domicilio no hay horas «express» en el reposo de otra: en_reposo es siempre falso.
  return query
  select s.profesional_id, s.profesional_nombre, s.slot, false, 0
    from public.slots_portal(v_negocio, p_servicio_ids, p_fecha, p_fecha, p_profesional_id,
                             true, v_viaje.ida, v_viaje.vuelta, null) s
   order by s.slot, s.profesional_nombre;
end;
$function$;

-- Publica a proposito (decision 2): la version a domicilio de disponibilidad_publica_cadena. Saca el
-- negocio del slug, no acepta un negocio_id, solo lee; el trayecto lo pone el salon segun la zona.
revoke all on function public.disponibilidad_publica_domicilio(text, uuid[], date, uuid, text) from public;
grant execute on function public.disponibilidad_publica_domicilio(text, uuid[], date, uuid, text) to anon, authenticated, service_role;


-- ---------------------------------------------------------------------------
-- 5. La reserva a domicilio guarda el precio y el trayecto de su zona
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.crear_cita_publica_domicilio(p_slug text, p_servicio_ids uuid[], p_profesional_id uuid, p_inicio timestamp with time zone, p_nombre text, p_telefono text, p_direccion text, p_codigo_postal text, p_email text DEFAULT NULL::text, p_notas text DEFAULT NULL::text, p_consiente_ia boolean DEFAULT false, p_captcha_token text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_negocio text;
  d record;
  v_viaje record;
  v_dir text := nullif(trim(regexp_replace(coalesce(p_direccion, ''), '\s+', ' ', 'g')), '');
  v_cp text := upper(regexp_replace(coalesce(p_codigo_postal, ''), '\s', '', 'g'));
  v_res jsonb;
  v_ids uuid[];
  v_ini timestamptz;
  v_fin timestamptz;
  v_primera uuid;
begin
  select negocio_id into v_negocio from public.negocio_portal where slug = p_slug and portal_activo = true;
  if v_negocio is null then raise exception 'Portal no disponible'; end if;

  select * into d from public.config_domicilio(v_negocio);
  if not (d.activo and d.en_portal) then
    raise exception 'Este salon ya no reserva citas a domicilio por internet';
  end if;
  if v_dir is null or char_length(v_dir) < 5 then raise exception 'Falta la direccion de la cita a domicilio'; end if;
  if char_length(v_dir) > 240 then raise exception 'La direccion es demasiado larga'; end if;
  if v_cp !~ '^[0-9A-Z-]{3,10}$' then raise exception 'Falta el codigo postal de la cita a domicilio'; end if;
  select * into v_viaje from public.viaje_domicilio(v_negocio, v_cp);
  if not v_viaje.llega then
    raise exception 'Ese codigo postal queda fuera de la zona a domicilio';
  end if;

  if p_servicio_ids is null or cardinality(p_servicio_ids) = 0 or cardinality(p_servicio_ids) > 4
     or (select count(*) from public.servicios s
          where s.id = any (p_servicio_ids) and s.negocio_id = v_negocio
            and s.reservable_online = true and s.activo = true)
        is distinct from (select count(distinct x) from unnest(p_servicio_ids) x) then
    raise exception 'Servicio no reservable';
  end if;
  if not exists (select 1 from public.profesionales pr
                  where pr.id = p_profesional_id and pr.negocio_id = v_negocio and pr.activo = true) then
    raise exception 'Profesional no valido';
  end if;

  -- El viaje se comprueba ANTES de crear, y el candado de validar_reserva se queda cogido hasta el
  -- final de la transaccion: la creacion de dentro vuelve a pedirlo (es reentrante) y ya no hay
  -- carrera entre comprobar y guardar.
  perform public.validar_reserva(v_negocio, p_servicio_ids, p_profesional_id, p_inicio, null, true, v_viaje.ida, v_viaje.vuelta);

  -- Captcha, limite por IP, telefono, cliente bloqueado, señal y canal: todo lo de siempre.
  -- crear_cita_publica vuelve a validar sin saber que es a domicilio: se le dice por la transaccion.
  perform set_config('mecha.reserva_a_domicilio', 'on', true);
  perform set_config('mecha.reserva_a_domicilio_cp', v_cp, true);
  if cardinality(p_servicio_ids) = 1 then
    v_res := public.crear_cita_publica(p_slug, p_servicio_ids[1], p_profesional_id, p_inicio, p_nombre, p_telefono,
                                       p_email, p_notas, p_consiente_ia, p_captcha_token, 'web');
  else
    v_res := public.crear_cita_publica_cadena(p_slug, p_servicio_ids, p_profesional_id, p_inicio, p_nombre, p_telefono,
                                              p_email, p_notas, p_consiente_ia, p_captcha_token, 'web');
  end if;
  perform set_config('mecha.reserva_a_domicilio', 'off', true);
  perform set_config('mecha.reserva_a_domicilio_cp', '', true);

  if jsonb_typeof(v_res->'tramos') = 'array' and jsonb_array_length(v_res->'tramos') > 0 then
    select array_agg((t->>'cita_id')::uuid) into v_ids from jsonb_array_elements(v_res->'tramos') t;
  else
    v_ids := array[(v_res->>'cita_id')::uuid];
  end if;

  select min(c.inicio), max(c.fin) into v_ini, v_fin
    from public.citas c where c.id = any (v_ids) and c.negocio_id = v_negocio;
  select c.id into v_primera
    from public.citas c where c.id = any (v_ids) and c.negocio_id = v_negocio
   order by c.inicio, c.orden_en_grupo nulls first limit 1;

  begin
    update public.citas c
       set domicilio = true,
           domicilio_direccion = left(case when position(v_cp in upper(v_dir)) > 0 then v_dir else v_dir || ', ' || v_cp end, 300),
           traslado_antes_min = case when c.inicio = v_ini then v_viaje.ida else 0 end,
           traslado_despues_min = case when c.fin = v_fin then v_viaje.vuelta else 0 end,
           domicilio_tarifa = case when c.id = v_primera and v_viaje.tarifa > 0 then v_viaje.tarifa else null end
     where c.id = any (v_ids) and c.negocio_id = v_negocio;
  exception when exclusion_violation then
    raise exception 'El hueco ya esta ocupado';
  end;

  return v_res || jsonb_build_object('domicilio', true, 'domicilio_tarifa', v_viaje.tarifa);
end;
$function$;


-- ---------------------------------------------------------------------------
-- 6. portal_info: el precio de cada zona
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.portal_info(p_slug text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case when np.negocio_id is null then null else jsonb_build_object(
    'negocio', jsonb_build_object(
      'slug', np.slug, 'nombre', np.nombre_publico, 'logo_url', np.logo_url, 'direccion', np.direccion,
      'telefono', np.telefono, 'web', np.web, 'idioma', np.idioma, 'mostrar_precios', np.mostrar_precios,
      'color_acento', np.color_acento,
      'ciudad', np.ciudad,
      'analytics_config', coalesce(np.analytics_config, '{"enabled": false, "measurementId": "", "consentGiven": false}'::jsonb),
      'captcha_site_key', np.captcha_site_key,
      'fondo_portal_url', np.fondo_portal_url,
      'suscripcion_activa', public.negocio_con_acceso(np.negocio_id),
      'zona', public.zona_negocio(np.negocio_id),
      'link_resena_google', np.link_resena_google,
      'funciones', jsonb_build_object(
        'lista_espera', np.negocio_id = 'demo_salon_001' or public.plan_incluye(np.negocio_id, 'lista_espera'),
        'resenas', np.negocio_id = 'demo_salon_001' or public.plan_incluye(np.negocio_id, 'resenas'),
        'senales', np.negocio_id = 'demo_salon_001' or public.plan_incluye(np.negocio_id, 'senales')
      ),
      -- Solo lo que hace falta para preguntar: el trayecto no se publica.
      'domicilio', (
        -- solo_domicilio va tambien con el portal a domicilio apagado: esa gente no atiende en el salon.
        select case when d.activo and d.en_portal then jsonb_build_object(
          'activo', true, 'tarifa', d.tarifa, 'codigos_postales', to_jsonb(d.codigos),
          'solo_salon', to_jsonb(d.solo_salon), 'solo_domicilio', to_jsonb(d.solo_domicilio),
          'sin_servicios', to_jsonb(d.sin_servicios),
          'zonas', coalesce((select jsonb_agg(jsonb_build_object('codigos', z->'codigos', 'tarifa', z->'tarifa'))
                               from jsonb_array_elements(d.zonas) z), '[]'::jsonb))
        else jsonb_build_object('activo', false, 'solo_domicilio', to_jsonb(d.solo_domicilio)) end
        from public.config_domicilio(np.negocio_id) d)
    ),
    'servicios', case when not public.negocio_con_acceso(np.negocio_id) then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'nombre', s.nombre, 'descripcion', s.descripcion, 'precio', s.precio,
        'duracion', s.duracion_activa_min + coalesce(s.duracion_espera_min,0) + coalesce(s.duracion_activa_extra_min,0),
        'categoria', s.categoria, 'categoria_id', s.categoria_id, 'categoria_nombre', cs.nombre,
        'categoria_color', cs.color, 'prepago', coalesce(s.prepago_requerido, false), 'foto_url', s.foto_url
      ) order by cs.orden nulls last, s.nombre)
      from public.servicios s left join public.categorias_servicio cs on cs.id = s.categoria_id
      where s.negocio_id = np.negocio_id and s.reservable_online = true and s.activo = true
    ), '[]'::jsonb) end,
    'profesionales', case when not public.negocio_con_acceso(np.negocio_id) then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('id', pr.id, 'nombre', pr.nombre, 'color', pr.color) order by pr.nombre)
      from public.profesionales pr where pr.negocio_id = np.negocio_id and pr.activo = true
    ), '[]'::jsonb) end
  ) end
  from public.negocio_portal np where np.slug = p_slug and np.portal_activo = true;
$function$;

commit;
