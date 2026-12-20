-- Domicilio: quien va a donde y que se hace en casa (21 dic 2026)
--
-- Hasta hoy el salon solo podia decir QUIEN va a domicilio (una lista; vacia = todos), y todo lo
-- que se reserva por internet se podia pedir en casa. Un salon real tiene tres clases de gente
-- (solo en el salon, solo a domicilio y los dos) y servicios que no se hacen en una casa (unas
-- mechas, por ejemplo). Esto lo deja decir y lo hace cumplir en el servidor.
--
-- Que hace:
--   * negocio_config.config.domicilioEquipo: { "<profesional>": "salon" | "ambos" | "domicilio" }.
--     Sin decir nada, "ambos". Sustituye a domicilioProfesionales (nadie la tenia rellena: se borra).
--   * negocio_config.config.domicilioSinServicios: los servicios que NO se hacen a domicilio. Es
--     una lista de exclusion a proposito: un servicio nuevo nace pudiendose hacer en casa, y quitar
--     el ultimo de la lista no enciende de golpe todo lo demas.
--   * config_domicilio() devuelve solo_salon, solo_domicilio y sin_servicios (en vez de
--     profesionales). Con el modulo apagado las tres llegan VACIAS: un modulo apagado no puede
--     dejar a nadie sin atender en el salon.
--   * slots_portal y dias_con_hueco (todo lo que el portal ofrece pasa por ahi) quitan a quien no
--     atiende en ese lugar, y a domicilio no ofrecen lo que no se hace en casa.
--   * validar_reserva (todo lo que se crea o se cambia pasa por ahi) lo comprueba. Una reserva a
--     domicilio se crea a traves de crear_cita_publica, que no sabe del domicilio: la marca
--     mecha.reserva_a_domicilio (local a la transaccion) se lo dice.
--   * crear_cita_publica_grupo_interna no pasa por validar_reserva: lleva su propia comprobacion.
--   * portal_info cuenta las tres listas para pintar el paso «¿Donde?».
--
-- Lo que NO hace: la agenda sigue dejando que el salon ponga a mano lo que quiera (avisa, no
-- prohibe), y al cambiar de hora una cita ya puesta no se le echa atras lo que el salon acepto.

begin;

-- ---------------------------------------------------------------------------
-- 1. La configuracion, leida en un solo sitio
-- ---------------------------------------------------------------------------

drop function if exists public.config_domicilio(text);

create function public.config_domicilio(p_negocio_id text)
returns table(activo boolean, en_portal boolean, ida integer, vuelta integer, tarifa numeric,
              codigos text[], solo_salon uuid[], solo_domicilio uuid[], sin_servicios uuid[])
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
    m.activo,
    coalesce(j->>'domicilioEnPortal', 'false') = 'true',
    case when j->>'domicilioIdaMin' ~ '^[0-9]{1,3}$' then least((j->>'domicilioIdaMin')::int, 240) else 20 end,
    case when j->>'domicilioVueltaMin' ~ '^[0-9]{1,3}$' then least((j->>'domicilioVueltaMin')::int, 240) else 20 end,
    case when j->>'domicilioTarifa' ~ '^[0-9]{1,4}(\.[0-9]{1,2})?$' then least((j->>'domicilioTarifa')::numeric, 1000) else 0 end,
    array(
      select distinct upper(regexp_replace(x, '\s', '', 'g'))
        from jsonb_array_elements_text(
               case when jsonb_typeof(j->'domicilioCodigosPostales') = 'array' then j->'domicilioCodigosPostales' else '[]'::jsonb end) x
       where regexp_replace(x, '\s', '', 'g') <> ''),
    array(select e.id from equipo e where e.donde = 'salon'),
    array(select e.id from equipo e where e.donde = 'domicilio'),
    array(
      select s.id
        from jsonb_array_elements_text(
               case when m.activo and jsonb_typeof(j->'domicilioSinServicios') = 'array' then j->'domicilioSinServicios' else '[]'::jsonb end) x
        join public.servicios s
          on x ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         and s.id = x::uuid and s.negocio_id = p_negocio_id)
  from m;
$function$;

comment on function public.config_domicilio(text) is
  'Domicilio de un salon: modulo encendido, si se reserva desde el portal, trayecto de ida y vuelta, tarifa, codigos postales, quien solo atiende en el salon, quien solo va a domicilio y que servicios no se hacen en casa. Con el modulo apagado las tres listas van vacias.';

-- Recibe un negocio_id y no se ata a quien llama: solo la usan las funciones definer del portal.
revoke all on function public.config_domicilio(text) from public, anon, authenticated;
grant execute on function public.config_domicilio(text) to service_role;

-- La lista vieja no la tenia rellena ningun salon (comprobado el 21 dic): se quita para que no
-- quede un ajuste que ya no lee nadie.
update public.negocio_config set config = config - 'domicilioProfesionales' where config ? 'domicilioProfesionales';

-- ---------------------------------------------------------------------------
-- 2. Lo que se ofrece: slots_portal y dias_con_hueco
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.slots_portal(p_negocio_id text, p_servicios uuid[], p_desde date, p_hasta date, p_profesional_id uuid DEFAULT NULL::uuid, p_domicilio boolean DEFAULT false, p_ida integer DEFAULT 0, p_vuelta integer DEFAULT 0, p_profesionales uuid[] DEFAULT NULL::uuid[])
 RETURNS TABLE(profesional_id uuid, profesional_nombre text, slot timestamp with time zone, dia date, total integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  r record;
  v_n int;
  v_min_ant int;
  v_recursos boolean;
  v_hoy date;
  v_aprovecha boolean;
  v_ida int := greatest(coalesce(p_ida, 0), 0);
  v_vuelta int := greatest(coalesce(p_vuelta, 0), 0);
  v_cfg record;
  v_fuera uuid[];
begin
  if p_servicios is null or cardinality(p_servicios) = 0 then return; end if;
  if not public.negocio_con_acceso(p_negocio_id) then return; end if;

  -- Quien no atiende en este lugar no sale, y a domicilio no sale lo que no se hace en casa.
  select * into v_cfg from public.config_domicilio(p_negocio_id);
  if coalesce(p_domicilio, false) and p_servicios && v_cfg.sin_servicios then return; end if;
  v_fuera := case when coalesce(p_domicilio, false) then v_cfg.solo_salon else v_cfg.solo_domicilio end;

  select * into r from public.reglas_reserva(p_negocio_id);
  -- A domicilio el profesional no esta en el salon para aprovechar un reposo, ni el suyo ni el de otra.
  v_aprovecha := r.aprovecha_reposo and not coalesce(p_domicilio, false);

  select count(*), max(coalesce(s.min_antelacion_min, 0)), bool_or(s.recurso_tipo is not null)
    into v_n, v_min_ant, v_recursos
    from public.servicios s
   where s.id = any (p_servicios) and s.negocio_id = p_negocio_id
     and s.reservable_online = true and s.activo = true;
  if v_n is distinct from (select count(distinct x) from unnest(p_servicios) x) then return; end if;

  v_min_ant := greatest(v_min_ant, r.antelacion_min);
  v_hoy := (now() at time zone r.zona)::date;

  return query
  with profs as (
    select pr.id, pr.nombre, w.rangos, w.total as t
      from public.profesionales pr
     cross join lateral public.ventanas_servicios(pr.id, p_servicios, v_aprovecha, r.margen_reposo_min) w
     where pr.negocio_id = p_negocio_id and pr.activo = true
       and (p_profesional_id is null or pr.id = p_profesional_id)
       and (p_profesionales is null or pr.id = any (p_profesionales))
       and not (pr.id = any (v_fuera))
       and not exists (
         select 1 from unnest(p_servicios) sv(id) where not public.profesional_ofrece_servicio(pr.id, sv.id))
  ),
  dias as (
    select g::date as d
      from generate_series(
        greatest(p_desde, v_hoy + case when r.mismo_dia then 0 else 1 end)::timestamp,
        least(p_hasta, v_hoy + r.antelacion_max_dias)::timestamp,
        interval '1 day') g
     where not exists (
       select 1 from public.cierres_negocio cn where cn.negocio_id = p_negocio_id and cn.fecha = g::date)
  ),
  gen as (
    -- La rejilla sigue alineada al horario; el viaje tiene que caber dentro de la jornada.
    select p.id, p.nombre, p.rangos, p.t, d.d, (g.ts at time zone r.zona) as instante
      from dias d
     cross join profs p
      join public.horarios_profesional h on h.profesional_id = p.id and h.dia_semana = extract(dow from d.d)::int
     cross join lateral generate_series(
       d.d + h.hora_inicio,
       d.d + h.hora_fin - make_interval(mins => p.t + v_vuelta),
       make_interval(mins => r.paso_min)) g(ts)
     where g.ts >= d.d + h.hora_inicio + make_interval(mins => v_ida)
  )
  select gen.id, gen.nombre, gen.instante, gen.d, gen.t
    from gen
   where gen.instante - make_interval(mins => v_ida) >= now() + make_interval(mins => v_min_ant)
     and public.hueco_libre(gen.id, gen.instante - make_interval(mins => v_ida),
                            public.rangos_con_traslado(gen.rangos, gen.t, v_ida, v_vuelta),
                            gen.t + v_ida + v_vuelta, v_aprovecha, r.margen_reposo_min)
     and (not coalesce(v_recursos, false) or public.recursos_libres(p_negocio_id, p_servicios, gen.id, gen.instante))
   order by gen.instante, gen.nombre;
end;
$function$;


CREATE OR REPLACE FUNCTION public.dias_con_hueco(p_negocio_id text, p_servicios uuid[], p_desde date, p_hasta date, p_profesional_id uuid DEFAULT NULL::uuid, p_domicilio boolean DEFAULT false, p_ida integer DEFAULT 0, p_vuelta integer DEFAULT 0, p_profesionales uuid[] DEFAULT NULL::uuid[])
 RETURNS SETOF date
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  r record;
  v_n int;
  v_min_ant int;
  v_recursos boolean;
  v_hoy date;
  v_aprovecha boolean;
  v_ida int := greatest(coalesce(p_ida, 0), 0);
  v_vuelta int := greatest(coalesce(p_vuelta, 0), 0);
  v_cfg record;
  v_fuera uuid[];
begin
  if p_servicios is null or cardinality(p_servicios) = 0 then return; end if;
  if not public.negocio_con_acceso(p_negocio_id) then return; end if;

  -- Quien no atiende en este lugar no sale, y a domicilio no sale lo que no se hace en casa.
  select * into v_cfg from public.config_domicilio(p_negocio_id);
  if coalesce(p_domicilio, false) and p_servicios && v_cfg.sin_servicios then return; end if;
  v_fuera := case when coalesce(p_domicilio, false) then v_cfg.solo_salon else v_cfg.solo_domicilio end;

  select * into r from public.reglas_reserva(p_negocio_id);
  v_aprovecha := r.aprovecha_reposo and not coalesce(p_domicilio, false);

  select count(*), max(coalesce(s.min_antelacion_min, 0)), bool_or(s.recurso_tipo is not null)
    into v_n, v_min_ant, v_recursos
    from public.servicios s
   where s.id = any (p_servicios) and s.negocio_id = p_negocio_id
     and s.reservable_online = true and s.activo = true;
  if v_n is distinct from (select count(distinct x) from unnest(p_servicios) x) then return; end if;

  v_min_ant := greatest(v_min_ant, r.antelacion_min);
  v_hoy := (now() at time zone r.zona)::date;

  return query
  with profs as materialized (
    select pr.id, w.rangos, w.total as t
      from public.profesionales pr
     cross join lateral public.ventanas_servicios(pr.id, p_servicios, v_aprovecha, r.margen_reposo_min) w
     where pr.negocio_id = p_negocio_id and pr.activo = true
       and (p_profesional_id is null or pr.id = p_profesional_id)
       and (p_profesionales is null or pr.id = any (p_profesionales))
       and not (pr.id = any (v_fuera))
       and not exists (
         select 1 from unnest(p_servicios) sv(id) where not public.profesional_ofrece_servicio(pr.id, sv.id))
  ),
  dias as (
    select g::date as d
      from generate_series(
        greatest(p_desde, v_hoy + case when r.mismo_dia then 0 else 1 end)::timestamp,
        least(p_hasta, v_hoy + r.antelacion_max_dias)::timestamp,
        interval '1 day') g
     where not exists (
       select 1 from public.cierres_negocio cn where cn.negocio_id = p_negocio_id and cn.fecha = g::date)
  )
  select d.d
    from dias d
   where exists (
     select 1
       from profs p
       join public.horarios_profesional h on h.profesional_id = p.id and h.dia_semana = extract(dow from d.d)::int
      cross join lateral generate_series(
        d.d + h.hora_inicio,
        d.d + h.hora_fin - make_interval(mins => p.t + v_vuelta),
        make_interval(mins => r.paso_min)) g(ts)
      where g.ts >= d.d + h.hora_inicio + make_interval(mins => v_ida)
        and (g.ts at time zone r.zona) - make_interval(mins => v_ida) >= now() + make_interval(mins => v_min_ant)
        and public.hueco_libre(p.id, (g.ts at time zone r.zona) - make_interval(mins => v_ida),
                               public.rangos_con_traslado(p.rangos, p.t, v_ida, v_vuelta),
                               p.t + v_ida + v_vuelta, v_aprovecha, r.margen_reposo_min)
        and (not coalesce(v_recursos, false)
             or public.recursos_libres(p_negocio_id, p_servicios, p.id, g.ts at time zone r.zona)))
   order by d.d;
end;
$function$;


-- ---------------------------------------------------------------------------
-- 3. Lo que se guarda: validar_reserva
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
  -- crear_cita_publica_domicilio lo marca para esta transaccion; aqui se respeta.
  if p_domicilio is null and p_excluir is null
     and coalesce(current_setting('mecha.reserva_a_domicilio', true), '') = 'on' then
    v_dom := true;
    v_ida := coalesce(v_cfg.ida, 0);
    v_vuelta := coalesce(v_cfg.vuelta, 0);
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
-- 4. Las RPC del portal a domicilio: el filtro ya lo hacen slots_portal y dias_con_hueco
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.portal_dias_domicilio(p_slug text, p_servicio_ids uuid[], p_profesional_id uuid DEFAULT NULL::uuid, p_dias integer DEFAULT 21)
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
begin
  select n.negocio_id into v_negocio from public.negocio_portal n where n.slug = p_slug and n.portal_activo = true;
  if v_negocio is null then return; end if;
  select * into d from public.config_domicilio(v_negocio);
  if not (d.activo and d.en_portal) then return; end if;
  v_hoy := (now() at time zone public.zona_negocio(v_negocio))::date;

  return query
  select x from public.dias_con_hueco(v_negocio, p_servicio_ids, v_hoy,
                                      v_hoy + least(greatest(coalesce(p_dias, 21), 1), 120) - 1, p_profesional_id,
                                      true, d.ida, d.vuelta, null) x;
end;
$function$;


CREATE OR REPLACE FUNCTION public.disponibilidad_publica_domicilio(p_slug text, p_servicio_ids uuid[], p_fecha date, p_profesional_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(profesional_id uuid, profesional_nombre text, slot timestamp with time zone, en_reposo boolean, reposo_disponible_min integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  v_negocio text;
  d record;
begin
  select n.negocio_id into v_negocio from public.negocio_portal n where n.slug = p_slug and n.portal_activo = true;
  if v_negocio is null then return; end if;
  select * into d from public.config_domicilio(v_negocio);
  if not (d.activo and d.en_portal) then return; end if;

  -- A domicilio no hay horas «express» en el reposo de otra: en_reposo es siempre falso.
  return query
  select s.profesional_id, s.profesional_nombre, s.slot, false, 0
    from public.slots_portal(v_negocio, p_servicio_ids, p_fecha, p_fecha, p_profesional_id,
                             true, d.ida, d.vuelta, null) s
   order by s.slot, s.profesional_nombre;
end;
$function$;


CREATE OR REPLACE FUNCTION public.crear_cita_publica_domicilio(p_slug text, p_servicio_ids uuid[], p_profesional_id uuid, p_inicio timestamp with time zone, p_nombre text, p_telefono text, p_direccion text, p_codigo_postal text, p_email text DEFAULT NULL::text, p_notas text DEFAULT NULL::text, p_consiente_ia boolean DEFAULT false, p_captcha_token text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_negocio text;
  d record;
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
  if cardinality(d.codigos) > 0 and not (v_cp = any (d.codigos)) then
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
  perform public.validar_reserva(v_negocio, p_servicio_ids, p_profesional_id, p_inicio, null, true, d.ida, d.vuelta);

  -- Captcha, limite por IP, telefono, cliente bloqueado, señal y canal: todo lo de siempre.
  -- crear_cita_publica vuelve a validar sin saber que es a domicilio: se le dice por la transaccion.
  perform set_config('mecha.reserva_a_domicilio', 'on', true);
  if cardinality(p_servicio_ids) = 1 then
    v_res := public.crear_cita_publica(p_slug, p_servicio_ids[1], p_profesional_id, p_inicio, p_nombre, p_telefono,
                                       p_email, p_notas, p_consiente_ia, p_captcha_token, 'web');
  else
    v_res := public.crear_cita_publica_cadena(p_slug, p_servicio_ids, p_profesional_id, p_inicio, p_nombre, p_telefono,
                                              p_email, p_notas, p_consiente_ia, p_captcha_token, 'web');
  end if;
  perform set_config('mecha.reserva_a_domicilio', 'off', true);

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
           traslado_antes_min = case when c.inicio = v_ini then d.ida else 0 end,
           traslado_despues_min = case when c.fin = v_fin then d.vuelta else 0 end,
           domicilio_tarifa = case when c.id = v_primera and d.tarifa > 0 then d.tarifa else null end
     where c.id = any (v_ids) and c.negocio_id = v_negocio;
  exception when exclusion_violation then
    raise exception 'El hueco ya esta ocupado';
  end;

  return v_res || jsonb_build_object('domicilio', true, 'domicilio_tarifa', d.tarifa);
end;
$function$;


-- ---------------------------------------------------------------------------
-- 5. La reserva de grupo tiene su propia comprobacion: es en el salon
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.crear_cita_publica_grupo_interna(p_slug text, p_inicio timestamp with time zone, p_reservante_nombre text, p_reservante_telefono text, p_reservante_email text, p_asistentes jsonb, p_consentimiento_datos boolean DEFAULT true, p_captcha_token text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_negocio text;
  v_solo_casa uuid[];
  v_grupo uuid := gen_random_uuid();
  v_cliente uuid;
  v_asistente jsonb;
  v_orden smallint := 0;
  v_cita_id uuid;
  v_result jsonb := '[]'::jsonb;
  v_dur int; v_espera int; v_extra int; v_min_ant int;
  v_fin timestamptz; v_fin_activa timestamptz; v_fin_espera timestamptz;
  v_servicio_id uuid; v_prof_id uuid; v_asist_nombre text; v_asist_notas text;
  v_tz text := 'Europe/Madrid';
  v_n int;
begin
  if not coalesce(p_consentimiento_datos, false) then
    raise exception 'Debes aceptar el tratamiento de datos para reservar.';
  end if;

  select negocio_id into v_negocio from public.negocio_portal where slug = p_slug and portal_activo = true;
  if v_negocio is null then raise exception 'Portal no disponible'; end if;
  select c.solo_domicilio into v_solo_casa from public.config_domicilio(v_negocio) c;
  v_tz := public.zona_negocio(v_negocio);

  if exists (select 1 from public.cierres_negocio cn
      where cn.negocio_id = v_negocio and cn.fecha = (p_inicio at time zone v_tz)::date) then
    raise exception 'El salon esta cerrado ese dia';
  end if;

  if coalesce(length(trim(p_reservante_nombre)), 0) < 2 then raise exception 'Indica tu nombre.'; end if;
  if coalesce(length(trim(p_reservante_telefono)), 0) < 6 then raise exception 'Indica un telefono valido.'; end if;

  if jsonb_typeof(p_asistentes) <> 'array' then raise exception 'Formato de asistentes invalido'; end if;
  v_n := jsonb_array_length(p_asistentes);
  if v_n < 1 then raise exception 'Añade al menos un asistente'; end if;
  if v_n > 6 then raise exception 'Máximo 6 asistentes por reserva de grupo'; end if;

  if exists (select 1 from public.clientes where negocio_id = v_negocio
      and public.normalizar_telefono(telefono) = public.normalizar_telefono(p_reservante_telefono) and bloqueado = true) then
    raise exception 'No es posible completar la reserva con estos datos. Contacta con el salon.';
  end if;

  if (select count(*) from public.citas c join public.clientes cl on cl.id = c.cliente_id
      where c.negocio_id = v_negocio and public.normalizar_telefono(cl.telefono) = public.normalizar_telefono(p_reservante_telefono)
        and c.estado in ('pendiente','confirmada') and c.inicio > now()) + v_n > 6 then
    raise exception 'Ya tienes muchas citas pendientes. Contacta con el salon para gestionar el grupo.';
  end if;

  if (select count(*) from public.citas where negocio_id = v_negocio and canal = 'web'
      and created_at > now() - interval '1 hour') + v_n >= 40 then
    raise exception 'La reserva online no esta disponible en este momento. Llama al salon, por favor.';
  end if;

  select id into v_cliente from public.clientes where negocio_id = v_negocio
    and public.normalizar_telefono(telefono) = public.normalizar_telefono(p_reservante_telefono) limit 1;
  if v_cliente is null then
    insert into public.clientes (negocio_id, nombre, telefono, email)
    values (v_negocio, left(trim(p_reservante_nombre), 120), trim(p_reservante_telefono),
            left(nullif(trim(p_reservante_email), ''), 200))
    returning id into v_cliente;
  end if;

  for v_asistente in select value from jsonb_array_elements(p_asistentes) loop
    v_orden := v_orden + 1;
    v_asist_nombre := left(trim(coalesce(v_asistente->>'nombre', '')), 120);
    v_servicio_id := (v_asistente->>'servicio_id')::uuid;
    v_prof_id := (v_asistente->>'profesional_id')::uuid;
    v_asist_notas := left(nullif(trim(coalesce(v_asistente->>'notas', '')), ''), 500);

    if v_asist_nombre = '' then raise exception 'Falta el nombre del asistente %', v_orden; end if;

    select duracion_activa_min, coalesce(duracion_espera_min,0), coalesce(duracion_activa_extra_min,0),
           coalesce(min_antelacion_min,0)
      into v_dur, v_espera, v_extra, v_min_ant
    from public.servicios
    where id = v_servicio_id and negocio_id = v_negocio and reservable_online = true and activo = true;
    if v_dur is null then raise exception 'Servicio no reservable para el asistente %', v_orden; end if;

    if not exists (select 1 from public.profesionales where id = v_prof_id and negocio_id = v_negocio and activo = true) then
      raise exception 'Profesional no valido para el asistente %', v_orden;
    end if;

    -- Override activo = false: ese profesional no realiza este servicio.
    if not public.profesional_ofrece_servicio(v_prof_id, v_servicio_id) then
      raise exception 'El profesional del asistente % no realiza ese servicio', v_orden;
    end if;
    if v_prof_id = any (v_solo_casa) then
      raise exception 'El profesional del asistente % no atiende en el salon', v_orden;
    end if;

    -- Duracion efectiva: override del profesional por encima del catalogo.
    select d.activa, d.espera, d.extra
      into v_dur, v_espera, v_extra
    from public.duracion_efectiva_profesional(v_servicio_id, v_prof_id, v_dur, v_espera, v_extra) d;

    v_fin_activa := p_inicio + make_interval(mins => v_dur);
    v_fin_espera := p_inicio + make_interval(mins => v_dur + v_espera);
    v_fin := p_inicio + make_interval(mins => v_dur + v_espera + v_extra);

    if p_inicio < now() + make_interval(mins => greatest(v_min_ant, 0)) then
      raise exception 'Fuera de la antelacion minima';
    end if;

    if not exists (select 1 from public.horarios_profesional h where h.profesional_id = v_prof_id
        and h.dia_semana = extract(dow from (p_inicio at time zone v_tz))::int
        and (p_inicio at time zone v_tz)::time >= h.hora_inicio and (v_fin at time zone v_tz)::time <= h.hora_fin) then
      raise exception 'Fuera del horario laboral del profesional del asistente %', v_orden;
    end if;

    if exists (
      select 1 from public.citas c
      cross join lateral public.ventanas_activas_cita(c.id, c.inicio, c.fin_activa, c.fin_espera, c.fin) v
      where c.profesional_id = v_prof_id
        and c.estado in ('pendiente','confirmada')
        and v.desde < v_fin
        and v.hasta > p_inicio
    ) then
      raise exception 'El hueco del asistente % ya esta ocupado', v_orden;
    end if;

    if exists (select 1 from public.bloqueos_profesional b where b.profesional_id = v_prof_id
        and b.inicio < v_fin and b.fin > p_inicio) then
      raise exception 'Profesional no disponible en el asistente %', v_orden;
    end if;

    insert into public.citas (
      negocio_id, profesional_id, servicio_id, cliente_id, inicio, fin, fin_activa, fin_espera,
      estado, canal, notas, deposito_requerido, deposito_pagado, confirmado_por_cliente,
      grupo_id, orden_en_grupo
    ) values (
      v_negocio, v_prof_id, v_servicio_id,
      case when v_orden = 1 then v_cliente else null end,
      p_inicio, v_fin, v_fin_activa, v_fin_espera,
      'confirmada', 'web',
      trim(concat('Grupo ', v_orden, '/', v_n, ' — ', v_asist_nombre,
                  case when v_asist_notas is not null then E'\n' || v_asist_notas else '' end)),
      false, false, true,
      v_grupo, v_orden
    ) returning id into v_cita_id;

    v_result := v_result || jsonb_build_array(jsonb_build_object(
      'cita_id', v_cita_id, 'orden', v_orden, 'nombre', v_asist_nombre
    ));
  end loop;

  return jsonb_build_object(
    'ok', true, 'grupo_id', v_grupo, 'cliente_id', v_cliente,
    'total', v_n, 'citas', v_result, 'inicio', p_inicio
  );
end;
$function$;


-- ---------------------------------------------------------------------------
-- 6. Lo que el portal necesita para pintarlo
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
          'sin_servicios', to_jsonb(d.sin_servicios))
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
