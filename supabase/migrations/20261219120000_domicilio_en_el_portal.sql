-- Citas a domicilio desde el portal, con su tarifa (19 dic 2026)
--
-- La primera version (20261217160000) solo dejaba marcar el domicilio desde la agenda. Esta deja
-- que la persona lo pida al reservar, y que el salon cobre el desplazamiento sin acordarse.
--
-- Que hace:
--   * citas.domicilio_tarifa: lo que cuesta ir. Va en la PRIMERA cita de la reserva (en una cadena,
--     solo en un tramo), para que el cobro la sume una vez.
--   * config_domicilio(): la configuracion del salon (negocio_config.config), leida en un solo sitio.
--     Son preferencias del salon, no limites de Mecha: pueden vivir en una tabla que escribe el salon.
--   * rangos_con_traslado(): convierte los rangos de una reserva en los de la reserva con su ida y su
--     vuelta. Con eso hueco_libre() comprueba el viaje sin cambiar de firma: se le llama con la hora
--     de SALIDA y el total con el viaje incluido.
--   * slots_portal, dias_con_hueco y validar_reserva ganan parametros con valor por defecto. Con los
--     valores por defecto dan exactamente lo mismo que antes (rangos_con_traslado(…, 0, 0) devuelve
--     sus rangos tal cual). Se BORRA la firma vieja en vez de dejarla al lado: dos firmas son una
--     llamada ambigua (PGRST203, vigilante bd-sobrecargas-rpc).
--   * Tres RPC nuevas del portal: portal_dias_domicilio, disponibilidad_publica_domicilio y
--     crear_cita_publica_domicilio. El trayecto y la tarifa los pone el SALON, nunca quien reserva.
--   * Un profesional a domicilio esta fuera del salon toda la cita, tambien durante el reposo: ni
--     una reserva a domicilio se mete en el reposo de otra, ni otra en el suyo (hueco_libre).
--   * portal_info y cita_publica cuentan lo que hace falta para pintarlo.
--
-- Lo que NO hace:
--   * El candado de la agenda (ventanas_ocupadas) sigue sellando solo trabajo y trayecto. Que el
--     salon ponga a mano una cita en el reposo de una a domicilio sigue siendo cosa suya.
--   * Las reservas de grupo siguen sin domicilio.

-- ---------------------------------------------------------------------------
-- 1. La tarifa en la cita
-- ---------------------------------------------------------------------------

alter table public.citas
  add column if not exists domicilio_tarifa numeric(8,2);

alter table public.citas drop constraint if exists citas_domicilio_tarifa;
alter table public.citas
  add constraint citas_domicilio_tarifa
    check (domicilio_tarifa is null or (domicilio and domicilio_tarifa >= 0 and domicilio_tarifa <= 1000));

comment on column public.citas.domicilio_tarifa is
  'Lo que se cobra por ir a domicilio. Solo en la primera cita de una reserva: el cobro la suma una vez.';

-- ---------------------------------------------------------------------------
-- 2. La configuracion del salon, leida en un solo sitio
-- ---------------------------------------------------------------------------

create or replace function public.config_domicilio(p_negocio_id text)
returns table(activo boolean, en_portal boolean, ida integer, vuelta integer, tarifa numeric,
              codigos text[], profesionales uuid[])
language sql
stable
set search_path to 'public'
as $function$
  with c as (
    select coalesce((select n.config from public.negocio_config n where n.negocio_id = p_negocio_id), '{}'::jsonb) as j
  )
  select
    coalesce(j->'modulos'->>'domicilio', 'false') = 'true',
    coalesce(j->>'domicilioEnPortal', 'false') = 'true',
    case when j->>'domicilioIdaMin' ~ '^[0-9]{1,3}$' then least((j->>'domicilioIdaMin')::int, 240) else 20 end,
    case when j->>'domicilioVueltaMin' ~ '^[0-9]{1,3}$' then least((j->>'domicilioVueltaMin')::int, 240) else 20 end,
    case when j->>'domicilioTarifa' ~ '^[0-9]{1,4}(\.[0-9]{1,2})?$' then least((j->>'domicilioTarifa')::numeric, 1000) else 0 end,
    array(
      select distinct upper(regexp_replace(x, '\s', '', 'g'))
        from jsonb_array_elements_text(
               case when jsonb_typeof(j->'domicilioCodigosPostales') = 'array' then j->'domicilioCodigosPostales' else '[]'::jsonb end) x
       where regexp_replace(x, '\s', '', 'g') <> ''),
    -- Solo los que existen y siguen en este salon: un id viejo o ajeno en la lista no cuenta.
    array(
      select pr.id
        from jsonb_array_elements_text(
               case when jsonb_typeof(j->'domicilioProfesionales') = 'array' then j->'domicilioProfesionales' else '[]'::jsonb end) x
        join public.profesionales pr
          on x ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         and pr.id = x::uuid and pr.negocio_id = p_negocio_id and pr.activo = true)
  from c;
$function$;

comment on function public.config_domicilio(text) is
  'Domicilio de un salon: modulo encendido, si se reserva desde el portal, trayecto de ida y vuelta, tarifa, codigos postales y quien va (vacio = todos).';

-- Recibe un negocio_id y no se ata a quien llama: solo la usan las funciones definer del portal.
revoke all on function public.config_domicilio(text) from public, anon, authenticated;
grant execute on function public.config_domicilio(text) to service_role;

-- ---------------------------------------------------------------------------
-- 3. Los rangos con el viaje
-- ---------------------------------------------------------------------------

-- Los rangos de una reserva van en minutos desde su inicio. Con viaje, el cero pasa a ser la hora de
-- SALIDA: el trabajo se corre la ida y el viaje ocupa [0, ida) y [ida + total, ida + total + vuelta).
create or replace function public.rangos_con_traslado(p_rangos int4range[], p_total integer, p_ida integer, p_vuelta integer)
returns int4range[]
language sql
immutable
parallel safe
set search_path to 'public'
as $function$
  select case
    when coalesce(p_ida, 0) <= 0 and coalesce(p_vuelta, 0) <= 0 then p_rangos
    else
      array(select int4range(0, p_ida) where coalesce(p_ida, 0) > 0)
      || array(select int4range(lower(r) + greatest(coalesce(p_ida, 0), 0), upper(r) + greatest(coalesce(p_ida, 0), 0))
                 from unnest(p_rangos) r where not isempty(r))
      || array(select int4range(greatest(coalesce(p_ida, 0), 0) + p_total,
                                greatest(coalesce(p_ida, 0), 0) + p_total + p_vuelta)
                where coalesce(p_vuelta, 0) > 0)
  end;
$function$;

revoke all on function public.rangos_con_traslado(int4range[], integer, integer, integer) from public, anon, authenticated;
grant execute on function public.rangos_con_traslado(int4range[], integer, integer, integer) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Fuera del salon toda la cita
-- ---------------------------------------------------------------------------

-- Igual que antes salvo una cosa: el reposo de una cita a domicilio no se ofrece a nadie, porque el
-- profesional esta en otra casa. Hoy no hay ninguna cita a domicilio, asi que nada cambia de hecho.
create or replace function public.hueco_libre(p_prof uuid, p_inicio timestamp with time zone, p_rangos int4range[], p_total integer, p_aprovecha boolean, p_margen integer, p_excluir uuid default null::uuid)
returns boolean
language sql
stable
set search_path to 'public'
as $function$
  select not exists (
    select 1
      from public.citas c
     cross join lateral public.ventanas_activas_cita(c.id, c.inicio, c.fin_activa, c.fin_espera, c.fin) v
     cross join unnest(p_rangos) n(rango)
     where c.profesional_id = p_prof
       and c.estado in ('pendiente', 'confirmada')
       and c.id is distinct from p_excluir
       and c.inicio < p_inicio + make_interval(mins => p_total)
       and c.fin > p_inicio
       and case when p_aprovecha and not c.domicilio
             then v.desde - case when v.desde > c.inicio then make_interval(mins => p_margen) else interval '0' end
             else c.inicio end < p_inicio + make_interval(mins => upper(n.rango))
       and case when p_aprovecha and not c.domicilio then v.hasta else c.fin end > p_inicio + make_interval(mins => lower(n.rango))
  )
  and not exists (
    select 1
      from public.citas c
     cross join unnest(p_rangos) n(rango)
     where c.profesional_id = p_prof
       and c.domicilio
       and c.estado in ('pendiente', 'confirmada')
       and c.id is distinct from p_excluir
       and (c.traslado_antes_min > 0 or c.traslado_despues_min > 0)
       and c.inicio - make_interval(mins => c.traslado_antes_min) < p_inicio + make_interval(mins => p_total)
       and c.fin + make_interval(mins => c.traslado_despues_min) > p_inicio
       and public.ventanas_traslado(c.inicio, c.fin, c.traslado_antes_min, c.traslado_despues_min)
           && tstzrange(p_inicio + make_interval(mins => lower(n.rango)),
                        p_inicio + make_interval(mins => upper(n.rango)))
  )
  and not exists (
    select 1 from public.bloqueos_profesional b
     where b.profesional_id = p_prof
       and b.inicio < p_inicio + make_interval(mins => p_total)
       and b.fin > p_inicio
  );
$function$;

-- ---------------------------------------------------------------------------
-- 5. Horas y dias libres, con viaje si lo hay
-- ---------------------------------------------------------------------------

drop function if exists public.slots_portal(text, uuid[], date, date, uuid);

create function public.slots_portal(
  p_negocio_id     text,
  p_servicios      uuid[],
  p_desde          date,
  p_hasta          date,
  p_profesional_id uuid default null,
  p_domicilio      boolean default false,
  p_ida            integer default 0,
  p_vuelta         integer default 0,
  p_profesionales  uuid[] default null
)
returns table(profesional_id uuid, profesional_nombre text, slot timestamp with time zone, dia date, total integer)
language plpgsql
stable security definer
set search_path to 'public'
as $function$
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
begin
  if p_servicios is null or cardinality(p_servicios) = 0 then return; end if;
  if not public.negocio_con_acceso(p_negocio_id) then return; end if;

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

-- Recibe un negocio_id: solo la llaman las RPC del portal, que lo sacan del slug.
revoke all on function public.slots_portal(text, uuid[], date, date, uuid, boolean, integer, integer, uuid[]) from public, anon, authenticated;
grant execute on function public.slots_portal(text, uuid[], date, date, uuid, boolean, integer, integer, uuid[]) to service_role;

drop function if exists public.dias_con_hueco(text, uuid[], date, date, uuid);

create function public.dias_con_hueco(
  p_negocio_id     text,
  p_servicios      uuid[],
  p_desde          date,
  p_hasta          date,
  p_profesional_id uuid default null,
  p_domicilio      boolean default false,
  p_ida            integer default 0,
  p_vuelta         integer default 0,
  p_profesionales  uuid[] default null
)
returns setof date
language plpgsql
stable security definer
set search_path to 'public'
as $function$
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
begin
  if p_servicios is null or cardinality(p_servicios) = 0 then return; end if;
  if not public.negocio_con_acceso(p_negocio_id) then return; end if;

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

-- Recibe un negocio_id: solo la llaman las RPC del portal, que lo sacan del slug.
revoke all on function public.dias_con_hueco(text, uuid[], date, date, uuid, boolean, integer, integer, uuid[]) from public, anon, authenticated;
grant execute on function public.dias_con_hueco(text, uuid[], date, date, uuid, boolean, integer, integer, uuid[]) to service_role;

-- ---------------------------------------------------------------------------
-- 6. Validar una reserva, con viaje si lo hay
-- ---------------------------------------------------------------------------

drop function if exists public.validar_reserva(text, uuid[], uuid, timestamptz, uuid);

create function public.validar_reserva(
  p_negocio_id text,
  p_servicios  uuid[],
  p_prof       uuid,
  p_inicio     timestamptz,
  p_excluir    uuid default null,
  p_domicilio  boolean default null,
  p_ida        integer default null,
  p_vuelta     integer default null
)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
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
  v_permitidos uuid[];
begin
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

  if v_dom then
    select c.profesionales into v_permitidos from public.config_domicilio(p_negocio_id) c;
    if cardinality(v_permitidos) > 0 and not (p_prof = any (v_permitidos)) then
      raise exception 'Ese profesional no hace citas a domicilio';
    end if;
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

-- Recibe un negocio_id y un profesional: solo la llaman las RPC del portal, que los sacan del slug.
revoke all on function public.validar_reserva(text, uuid[], uuid, timestamptz, uuid, boolean, integer, integer) from public, anon, authenticated;
grant execute on function public.validar_reserva(text, uuid[], uuid, timestamptz, uuid, boolean, integer, integer) to service_role;

-- ---------------------------------------------------------------------------
-- 7. Las RPC del portal para el domicilio
-- ---------------------------------------------------------------------------

create or replace function public.portal_dias_domicilio(
  p_slug           text,
  p_servicio_ids   uuid[],
  p_profesional_id uuid default null,
  p_dias           integer default 21
)
returns table(dia date)
language plpgsql
stable security definer
set search_path to 'public'
as $function$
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
                                      true, d.ida, d.vuelta, nullif(d.profesionales, '{}'::uuid[])) x;
end;
$function$;

-- Publica a proposito (decision 2): es la version a domicilio de portal_dias_disponibles_cadena. Saca el
-- negocio del slug, no acepta un negocio_id, solo lee y el trayecto lo pone el salon.
revoke all on function public.portal_dias_domicilio(text, uuid[], uuid, integer) from public;
grant execute on function public.portal_dias_domicilio(text, uuid[], uuid, integer) to anon, authenticated, service_role;

create or replace function public.disponibilidad_publica_domicilio(
  p_slug           text,
  p_servicio_ids   uuid[],
  p_fecha          date,
  p_profesional_id uuid default null
)
returns table(profesional_id uuid, profesional_nombre text, slot timestamp with time zone, en_reposo boolean, reposo_disponible_min integer)
language plpgsql
stable security definer
set search_path to 'public'
as $function$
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
                             true, d.ida, d.vuelta, nullif(d.profesionales, '{}'::uuid[])) s
   order by s.slot, s.profesional_nombre;
end;
$function$;

-- Publica a proposito (decision 2): la version a domicilio de disponibilidad_publica_cadena. Saca el
-- negocio del slug, no acepta un negocio_id, solo lee y el trayecto lo pone el salon.
revoke all on function public.disponibilidad_publica_domicilio(text, uuid[], date, uuid) from public;
grant execute on function public.disponibilidad_publica_domicilio(text, uuid[], date, uuid) to anon, authenticated, service_role;

create or replace function public.crear_cita_publica_domicilio(
  p_slug           text,
  p_servicio_ids   uuid[],
  p_profesional_id uuid,
  p_inicio         timestamptz,
  p_nombre         text,
  p_telefono       text,
  p_direccion      text,
  p_codigo_postal  text,
  p_email          text default null,
  p_notas          text default null,
  p_consiente_ia   boolean default false,
  p_captcha_token  text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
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
  if cardinality(p_servicio_ids) = 1 then
    v_res := public.crear_cita_publica(p_slug, p_servicio_ids[1], p_profesional_id, p_inicio, p_nombre, p_telefono,
                                       p_email, p_notas, p_consiente_ia, p_captcha_token, 'web');
  else
    v_res := public.crear_cita_publica_cadena(p_slug, p_servicio_ids, p_profesional_id, p_inicio, p_nombre, p_telefono,
                                              p_email, p_notas, p_consiente_ia, p_captcha_token, 'web');
  end if;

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

-- Publica a proposito (decision 2): la reserva a domicilio del portal. Saca el negocio del slug, exige
-- el telefono como siempre y delega en crear_cita_publica(_cadena), con su captcha y su limite por IP.
revoke all on function public.crear_cita_publica_domicilio(text, uuid[], uuid, timestamptz, text, text, text, text, text, text, boolean, text) from public;
grant execute on function public.crear_cita_publica_domicilio(text, uuid[], uuid, timestamptz, text, text, text, text, text, text, boolean, text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 8. Lo que el portal necesita para pintarlo
-- ---------------------------------------------------------------------------

create or replace function public.portal_info(p_slug text)
returns jsonb
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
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
        select case when d.activo and d.en_portal then jsonb_build_object(
          'activo', true, 'tarifa', d.tarifa,
          'codigos_postales', to_jsonb(d.codigos), 'profesionales', to_jsonb(d.profesionales))
        else jsonb_build_object('activo', false) end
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

create or replace function public.cita_publica(p_slug text, p_cita_id uuid, p_telefono text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_negocio text;
  v_cita    record;
  v_tramos  jsonb;
  v_token   text;
  v_tarifa  numeric;
begin
  select negocio_id into v_negocio
  from public.negocio_portal
  where slug = p_slug and portal_activo = true;
  if v_negocio is null then
    return jsonb_build_object('ok', false, 'motivo', 'portal');
  end if;

  select c.id, c.estado, c.inicio, c.fin, c.servicio_id, c.profesional_id, c.grupo_id,
         c.cliente_id, cl.consiente_ia,
         coalesce(c.es_oferta_espera, false) as es_oferta_espera,
         coalesce(c.deposito_requerido, false) as deposito_requerido,
         coalesce(c.deposito_pagado, false) as deposito_pagado,
         c.domicilio, c.domicilio_direccion, c.domicilio_tarifa,
         coalesce(s.nombre, '')            as servicio,
         coalesce(s.cancelacion_horas, 24) as cancelacion_horas,
         coalesce(pr.nombre, '')           as profesional,
         coalesce(np.nombre_publico, '')   as salon
    into v_cita
  from public.citas c
  join public.clientes cl       on cl.id = c.cliente_id
  join public.negocio_portal np on np.negocio_id = c.negocio_id
  left join public.servicios s     on s.id = c.servicio_id
  left join public.profesionales pr on pr.id = c.profesional_id
  where c.id = p_cita_id and c.negocio_id = v_negocio
    and public.normalizar_telefono(cl.telefono) = public.normalizar_telefono(p_telefono);

  if v_cita.id is null then
    return jsonb_build_object('ok', false, 'motivo', 'no_encontrada');
  end if;

  v_tarifa := v_cita.domicilio_tarifa;
  if v_cita.grupo_id is not null then
    select jsonb_agg(jsonb_build_object(
             'cita_id', t.id, 'servicio_id', t.servicio_id, 'servicio', coalesce(s.nombre, ''),
             'inicio', t.inicio, 'fin', t.fin) order by t.orden_en_grupo nulls first, t.inicio),
           sum(t.domicilio_tarifa)
      into v_tramos, v_tarifa
      from public.citas t
      left join public.servicios s on s.id = t.servicio_id
     where t.grupo_id = v_cita.grupo_id and t.cliente_id = v_cita.cliente_id
       and t.estado <> 'cancelada';
  end if;

  if v_cita.deposito_requerido and not v_cita.deposito_pagado then
    select e.token into v_token
      from public.cita_pago_enlaces e
     where e.cita_id = p_cita_id and e.tipo = 'senal' and e.expira_at > now()
     order by e.created_at desc limit 1;
  end if;

  return jsonb_build_object(
    'ok', true,
    'cita_id', v_cita.id,
    'estado', v_cita.estado,
    'cliente_id', v_cita.cliente_id,
    'consiente_ia', v_cita.consiente_ia,
    'servicio_id', v_cita.servicio_id,
    'servicio', v_cita.servicio,
    'profesional_id', v_cita.profesional_id,
    'profesional', v_cita.profesional,
    'inicio', v_cita.inicio,
    'fin', v_cita.fin,
    'salon', v_cita.salon,
    'slug', p_slug,
    'es_oferta_espera', v_cita.es_oferta_espera,
    'deposito_requerido', v_cita.deposito_requerido,
    'deposito_pagado', v_cita.deposito_pagado,
    'cancelable', (v_cita.estado in ('pendiente','confirmada') and v_cita.inicio > now()),
    'cancelacion_horas', v_cita.cancelacion_horas,
    'fuera_de_plazo', (v_cita.inicio < now() + make_interval(hours => v_cita.cancelacion_horas)),
    'tramos', coalesce(v_tramos, '[]'::jsonb),
    'pago_token', v_token,
    'domicilio', v_cita.domicilio,
    'domicilio_direccion', case when v_cita.domicilio then v_cita.domicilio_direccion end,
    'domicilio_tarifa', case when v_cita.domicilio then v_tarifa end
  );
end;
$function$;
