-- Una sola verdad para los huecos y para las reglas de cada salon.
--
-- POR QUE. Habia cuatro copias casi iguales del calculo de huecos y tres de la validacion, y habian
-- divergido. Medido el 6 nov 2026 con un salon de prueba:
--   * Ajustes que no hacian nada: antelacion minima y maxima, reservar el mismo dia, aprovechar el
--     reposo, margen de reposo y modo de confirmacion. Ni la BD ni el portal los leian.
--   * Hora de Madrid escrita a mano en 15 funciones. En un salon de Canarias las ultimas horas del
--     dia se ofrecian y luego se rechazaban, y los WhatsApp decian una hora de mas.
--   * Los dias disponibles no miraban ni la suscripcion ni los recursos: ofrecian dias sin hueco.
--   * El reposo solo se aprovechaba a medias: un tinte nuevo cuyo reposo envolvia una cita ya
--     puesta se rechazaba, y es justo lo que Mecha promete.
--   * Tras un no-show el portal ofrecia el hueco y al reservar saltaba un error crudo de SQL: el
--     candado contaba estados que la disponibilidad no contaba.
--   * Las cadenas de servicios no tienen candado en BD: dos reservas a la vez podian pisarse.
--
-- COMO. reglas_reserva() lee la configuracion. slots_portal() genera los huecos para todos.
-- validar_reserva() comprueba lo mismo al guardar. Lo que se ensena y lo que se acepta ya no
-- pueden diverger.

-- 1. Reglas de cada salon.
create or replace function public.zona_negocio(p_negocio_id text)
returns text
language sql
stable
set search_path to 'public'
as $fn$
  select coalesce(
    (select nullif(c.config->>'timezone', '') from public.negocio_config c where c.negocio_id = p_negocio_id),
    'Europe/Madrid');
$fn$;

create or replace function public.reglas_reserva(p_negocio_id text)
returns table (
  zona text,
  antelacion_min int,
  antelacion_max_dias int,
  mismo_dia boolean,
  paso_min int,
  aprovecha_reposo boolean,
  margen_reposo_min int,
  confirmacion_manual boolean
)
language sql
stable
set search_path to 'public'
as $fn$
  with c as (
    select coalesce((select n.config from public.negocio_config n where n.negocio_id = p_negocio_id), '{}'::jsonb) as j
  )
  select
    public.zona_negocio(p_negocio_id),
    case when j->>'antelacionGlobal' ~ '^[0-9]+(\.[0-9]+)?$' then ceil((j->>'antelacionGlobal')::numeric)::int else 0 end,
    case when j->>'antelacionMax' ~ '^[0-9]+$' and (j->>'antelacionMax')::int > 0 then (j->>'antelacionMax')::int else 60 end,
    coalesce(j->>'permitirMismoDia', 'true') <> 'false',
    -- La agenda admite 60, pero un portal que solo ofrece horas en punto pierde reservas.
    case when j->>'slotInterval' = '15' then 15 when j->>'slotInterval' in ('30', '60') then 30 else 15 end,
    coalesce(j->>'aprovecharReposo', 'true') <> 'false' and coalesce(j->>'solapamiento', 'reposo') <> 'nunca',
    case when j->>'reposoMargen' ~ '^[0-9]+$' then least((j->>'reposoMargen')::int, 30) else 0 end,
    coalesce(j->>'confirmacionModo', 'auto') = 'manual'
  from c;
$fn$;

-- 2. Que ocupa de verdad una reserva, en minutos desde su inicio. Con reposo, el profesional queda
-- libre entre medias. Sin aprovechar el reposo, ocupa todo.
create or replace function public.ventanas_servicios(
  p_prof uuid, p_servicios uuid[], p_aprovecha boolean, p_margen int,
  out rangos int4range[], out total int)
language plpgsql
stable
set search_path to 'public'
as $fn$
declare
  r record;
  v_desde int := 0;
begin
  rangos := '{}';
  for r in
    select d.activa, d.espera, d.extra, d.total as t
      from unnest(p_servicios) with ordinality u(id, n)
      join public.servicios s on s.id = u.id
     cross join lateral public.duracion_efectiva_profesional(
       u.id, p_prof, s.duracion_activa_min,
       coalesce(s.duracion_espera_min, 0), coalesce(s.duracion_activa_extra_min, 0)) d
     order by u.n
  loop
    if p_aprovecha and r.espera > 0 then
      rangos := rangos || int4range(v_desde, v_desde + r.activa);
      if r.extra > 0 then
        rangos := rangos || int4range(v_desde + r.activa + greatest(r.espera - p_margen, 0), v_desde + r.t);
      end if;
    else
      rangos := rangos || int4range(v_desde, v_desde + r.t);
    end if;
    v_desde := v_desde + r.t;
  end loop;
  total := v_desde;
end;
$fn$;

-- 3. El hueco. Compara ventanas de trabajo contra ventanas de trabajo: asi cabe una cita en un
-- reposo, y tambien un tinte cuyo reposo envuelve a otra cita.
create or replace function public.hueco_libre(
  p_prof uuid, p_inicio timestamptz, p_rangos int4range[], p_total int,
  p_aprovecha boolean, p_margen int, p_excluir uuid default null)
returns boolean
language sql
stable
set search_path to 'public'
as $fn$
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
       and case when p_aprovecha
             then v.desde - case when v.desde > c.inicio then make_interval(mins => p_margen) else interval '0' end
             else c.inicio end < p_inicio + make_interval(mins => upper(n.rango))
       and case when p_aprovecha then v.hasta else c.fin end > p_inicio + make_interval(mins => lower(n.rango))
  )
  and not exists (
    select 1 from public.bloqueos_profesional b
     where b.profesional_id = p_prof
       and b.inicio < p_inicio + make_interval(mins => p_total)
       and b.fin > p_inicio
  );
$fn$;

create or replace function public.recursos_libres(p_negocio_id text, p_servicios uuid[], p_prof uuid, p_inicio timestamptz)
returns boolean
language plpgsql
stable
set search_path to 'public'
as $fn$
declare
  r record;
  v_desde int := 0;
begin
  for r in
    select s.recurso_tipo, coalesce(s.recurso_fase, 'final') as fase, d.activa, d.espera, d.total as t
      from unnest(p_servicios) with ordinality u(id, n)
      join public.servicios s on s.id = u.id
     cross join lateral public.duracion_efectiva_profesional(
       u.id, p_prof, s.duracion_activa_min,
       coalesce(s.duracion_espera_min, 0), coalesce(s.duracion_activa_extra_min, 0)) d
     order by u.n
  loop
    if r.recurso_tipo is not null and not public.recurso_hay_hueco_negocio(
         p_negocio_id, r.recurso_tipo,
         p_inicio + make_interval(mins => v_desde + case when r.fase = 'completa' then 0 else r.activa + r.espera end),
         p_inicio + make_interval(mins => v_desde + r.t)) then
      return false;
    end if;
    v_desde := v_desde + r.t;
  end loop;
  return true;
end;
$fn$;

-- 4. Los huecos que se ofrecen, para un dia o para muchos, con uno o con varios servicios.
create or replace function public.slots_portal(
  p_negocio_id text, p_servicios uuid[], p_desde date, p_hasta date, p_profesional_id uuid default null)
returns table (profesional_id uuid, profesional_nombre text, slot timestamptz, dia date, total int)
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
#variable_conflict use_column
declare
  r record;
  v_n int;
  v_min_ant int;
  v_recursos boolean;
  v_hoy date;
begin
  if p_servicios is null or cardinality(p_servicios) = 0 then return; end if;
  if not public.negocio_con_acceso(p_negocio_id) then return; end if;

  select * into r from public.reglas_reserva(p_negocio_id);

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
     cross join lateral public.ventanas_servicios(pr.id, p_servicios, r.aprovecha_reposo, r.margen_reposo_min) w
     where pr.negocio_id = p_negocio_id and pr.activo = true
       and (p_profesional_id is null or pr.id = p_profesional_id)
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
    select p.id, p.nombre, p.rangos, p.t, d.d, (g.ts at time zone r.zona) as instante
      from dias d
     cross join profs p
      join public.horarios_profesional h on h.profesional_id = p.id and h.dia_semana = extract(dow from d.d)::int
     cross join lateral generate_series(
       d.d + h.hora_inicio,
       d.d + h.hora_fin - make_interval(mins => p.t),
       make_interval(mins => r.paso_min)) g(ts)
  )
  select gen.id, gen.nombre, gen.instante, gen.d, gen.t
    from gen
   where gen.instante >= now() + make_interval(mins => v_min_ant)
     and public.hueco_libre(gen.id, gen.instante, gen.rangos, gen.t, r.aprovecha_reposo, r.margen_reposo_min)
     and (not coalesce(v_recursos, false) or public.recursos_libres(p_negocio_id, p_servicios, gen.id, gen.instante))
   order by gen.instante, gen.nombre;
end;
$fn$;

create or replace function public.reposo_en_slot(p_prof uuid, p_inicio timestamptz, p_total int)
returns table (en_reposo boolean, disponible_min int)
language sql
stable
set search_path to 'public'
as $fn$
  select
    exists (
      select 1 from public.citas c
       where c.profesional_id = p_prof and c.estado in ('pendiente', 'confirmada')
         and c.inicio < p_inicio + make_interval(mins => p_total) and c.fin > p_inicio),
    (select min(round(extract(epoch from (
        coalesce(
          (select min(v.desde)
             from public.ventanas_activas_cita(c.id, c.inicio, c.fin_activa, c.fin_espera, c.fin) v
            where v.desde >= p_inicio),
          c.fin) - p_inicio)) / 60)::int)
       from public.citas c
      where c.profesional_id = p_prof and c.estado in ('pendiente', 'confirmada')
        and c.inicio < p_inicio + make_interval(mins => p_total) and c.fin > p_inicio);
$fn$;

create or replace function public.disponibilidad_publica(
  p_slug text, p_servicio_id uuid, p_fecha date, p_profesional_id uuid default null)
returns table (profesional_id uuid, profesional_nombre text, slot timestamptz, en_reposo boolean, reposo_disponible_min int)
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $fn$
#variable_conflict use_column
declare
  v_negocio text;
begin
  select n.negocio_id into v_negocio from public.negocio_portal n where n.slug = p_slug and n.portal_activo = true;
  if v_negocio is null then return; end if;

  return query
  select s.profesional_id, s.profesional_nombre, s.slot, o.en_reposo, o.disponible_min
    from public.slots_portal(v_negocio, array[p_servicio_id], p_fecha, p_fecha, p_profesional_id) s
   cross join lateral public.reposo_en_slot(s.profesional_id, s.slot, s.total) o
   order by s.slot, s.profesional_nombre;
end;
$fn$;

create or replace function public.disponibilidad_publica_cadena(
  p_slug text, p_servicio_ids uuid[], p_fecha date, p_profesional_id uuid default null)
returns table (profesional_id uuid, profesional_nombre text, slot timestamptz, en_reposo boolean, reposo_disponible_min int)
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
#variable_conflict use_column
declare
  v_negocio text;
begin
  select n.negocio_id into v_negocio from public.negocio_portal n where n.slug = p_slug and n.portal_activo = true;
  if v_negocio is null then return; end if;

  return query
  select s.profesional_id, s.profesional_nombre, s.slot, o.en_reposo, o.disponible_min
    from public.slots_portal(v_negocio, p_servicio_ids, p_fecha, p_fecha, p_profesional_id) s
   cross join lateral public.reposo_en_slot(s.profesional_id, s.slot, s.total) o
   order by s.slot, s.profesional_nombre;
end;
$fn$;

create or replace function public.portal_dias_disponibles(
  p_slug text, p_servicio_id uuid, p_profesional_id uuid default null, p_dias integer default 21)
returns table (dia date)
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
#variable_conflict use_column
declare
  v_negocio text;
  v_hoy date;
begin
  select n.negocio_id into v_negocio from public.negocio_portal n where n.slug = p_slug and n.portal_activo = true;
  if v_negocio is null then return; end if;
  v_hoy := (now() at time zone public.zona_negocio(v_negocio))::date;

  return query
  select distinct s.dia
    from public.slots_portal(v_negocio, array[p_servicio_id], v_hoy,
                             v_hoy + least(greatest(coalesce(p_dias, 21), 1), 120) - 1, p_profesional_id) s
   order by s.dia;
end;
$fn$;

create or replace function public.portal_dias_disponibles_cadena(
  p_slug text, p_servicio_ids uuid[], p_profesional_id uuid default null, p_dias integer default 21)
returns table (dia date)
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
#variable_conflict use_column
declare
  v_negocio text;
  v_hoy date;
begin
  select n.negocio_id into v_negocio from public.negocio_portal n where n.slug = p_slug and n.portal_activo = true;
  if v_negocio is null then return; end if;
  v_hoy := (now() at time zone public.zona_negocio(v_negocio))::date;

  return query
  select distinct s.dia
    from public.slots_portal(v_negocio, p_servicio_ids, v_hoy,
                             v_hoy + least(greatest(coalesce(p_dias, 21), 1), 120) - 1, p_profesional_id) s
   order by s.dia;
end;
$fn$;

-- Lo mismo que slots_portal, al guardar. Nadie llega aqui sin haber visto el hueco salvo quien
-- llama a la API a mano o quien se le adelantan: por eso cada motivo tiene su mensaje.
create or replace function public.validar_reserva(
  p_negocio_id text, p_servicios uuid[], p_prof uuid, p_inicio timestamptz, p_excluir uuid default null)
returns void
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  r record;
  w record;
  v_min_ant int;
  v_dia date;
begin
  select * into r from public.reglas_reserva(p_negocio_id);
  v_dia := (p_inicio at time zone r.zona)::date;

  -- Comprobar y guardar tiene que ser atomico. Las cadenas no tienen candado en BD, y sin esto dos
  -- reservas simultaneas pasarian las dos.
  perform pg_advisory_xact_lock(hashtext('reserva:' || p_prof::text || ':' || v_dia::text));

  if exists (select 1 from public.cierres_negocio cn where cn.negocio_id = p_negocio_id and cn.fecha = v_dia) then
    raise exception 'El salon esta cerrado ese dia';
  end if;

  select greatest(coalesce(max(s.min_antelacion_min), 0), r.antelacion_min) into v_min_ant
    from public.servicios s where s.id = any (p_servicios);
  if p_inicio < now() + make_interval(mins => v_min_ant) then
    raise exception 'Fuera de la antelacion minima';
  end if;
  if v_dia > (now() at time zone r.zona)::date + r.antelacion_max_dias then
    raise exception 'Todavia no se puede reservar con tanta antelacion';
  end if;
  if not r.mismo_dia and v_dia = (now() at time zone r.zona)::date then
    raise exception 'Este salon no admite reservas para el mismo dia';
  end if;

  select * into w from public.ventanas_servicios(p_prof, p_servicios, r.aprovecha_reposo, r.margen_reposo_min);

  if not exists (
    select 1 from public.horarios_profesional h
     where h.profesional_id = p_prof
       and h.dia_semana = extract(dow from v_dia)::int
       and (p_inicio at time zone r.zona)::time >= h.hora_inicio
       and ((p_inicio + make_interval(mins => w.total)) at time zone r.zona)::time <= h.hora_fin
       and ((p_inicio + make_interval(mins => w.total)) at time zone r.zona)::date = v_dia
  ) then
    raise exception 'Fuera del horario laboral';
  end if;

  if not public.hueco_libre(p_prof, p_inicio, w.rangos, w.total, r.aprovecha_reposo, r.margen_reposo_min, p_excluir) then
    raise exception 'El hueco ya esta ocupado';
  end if;

  if not public.recursos_libres(p_negocio_id, p_servicios, p_prof, p_inicio) then
    raise exception 'El hueco ya esta ocupado';
  end if;
end;
$fn$;

alter function public.crear_cita_publica_legacy_20260908(text, uuid, uuid, timestamptz, text, text, text, text, boolean, text, text)
  rename to crear_cita_publica_interna;

alter function public.crear_cita_publica_grupo_legacy_20260908(text, timestamp with time zone, text, text, text, jsonb, boolean, text)
  rename to crear_cita_publica_grupo_interna;

-- 5. La creacion y la modificacion pasan por validar_reserva.

CREATE OR REPLACE FUNCTION "public"."crear_cita_publica_interna"("p_slug" "text", "p_servicio_id" "uuid", "p_profesional_id" "uuid", "p_inicio" timestamp with time zone, "p_nombre" "text", "p_telefono" "text", "p_email" "text" DEFAULT NULL::"text", "p_notas" "text" DEFAULT NULL::"text", "p_consiente_ia" boolean DEFAULT false, "p_captcha_token" "text" DEFAULT NULL::"text", "p_canal" "text" DEFAULT 'web'::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_negocio text; v_dur int; v_espera int; v_extra int; v_total int; v_min_ant int;
  v_precio numeric; v_prepago boolean; v_prepago_pct numeric; v_prepago_fijo numeric;
  v_cliente uuid; v_cita uuid; v_fin timestamptz; v_fin_activa timestamptz; v_fin_espera timestamptz;
  v_deposito numeric := 0; v_estado text; v_canal text; v_tz text := 'Europe/Madrid';
  v_nivel_sin_deposito boolean := false;
  v_ip text;
  v_captcha_exigido boolean := false;
  v_tel_clean text;
begin
  v_canal := case when p_canal in ('web','whatsapp','agente_voz','asistente_ia') then p_canal else 'web' end;

  select negocio_id, coalesce(captcha_activo, false)
    into v_negocio, v_captcha_exigido
  from public.negocio_portal
  where slug = p_slug and portal_activo = true;

  if v_negocio is null then raise exception 'Portal no disponible'; end if;
  v_tz := public.zona_negocio(v_negocio);

  -- Gate de suscripcion: salon caducado o sin acceso
  if not public.negocio_con_acceso(v_negocio) then
    raise exception 'El servicio de reserva online no esta disponible temporalmente para este salon. Por favor, contacta directamente con el establecimiento.';
  end if;

  -- Rate Limiting por IP para canal web (max 5 peticiones por minuto)
  if v_canal = 'web' then
    v_ip := public.request_ip();
    if not public.rate_limit_ok('crear_cita_publica_ip', v_ip, 5, interval '1 minute') then
      raise exception 'Demasiados intentos desde esta conexión. Por favor, espera un minuto o contacta con el salón.';
    end if;
  end if;

  -- Validación de Captcha de un solo uso
  if p_captcha_token is not null and length(trim(p_captcha_token)) > 0 then
    if not public.consumir_captcha_token(p_captcha_token) then
      raise exception 'La verificación de seguridad ha caducado o no es válida. Por favor, inténtalo de nuevo.';
    end if;
  end if;

  if coalesce(length(trim(p_nombre)), 0) < 2 then raise exception 'Indica tu nombre.'; end if;

  -- Validación y normalización de teléfono
  v_tel_clean := regexp_replace(coalesce(p_telefono, ''), '\D', '', 'g');
  if coalesce(length(public.normalizar_telefono(p_telefono)), 0) < 7 or length(v_tel_clean) < 8 then
    raise exception 'Indica un teléfono móvil válido para la confirmación de la cita.';
  end if;

  select duracion_activa_min, coalesce(duracion_espera_min,0), coalesce(duracion_activa_extra_min,0),
         coalesce(min_antelacion_min,0), precio, coalesce(prepago_requerido,false), prepago_porcentaje, prepago_cantidad_fija
    into v_dur, v_espera, v_extra, v_min_ant, v_precio, v_prepago, v_prepago_pct, v_prepago_fijo
  from public.servicios
  where id = p_servicio_id and negocio_id = v_negocio and reservable_online = true and activo = true;

  if v_dur is null then raise exception 'Servicio no reservable'; end if;

  if not exists (select 1 from public.profesionales where id = p_profesional_id and negocio_id = v_negocio and activo = true)
  then raise exception 'Profesional no valido'; end if;

  -- Override activo = false: ese profesional no realiza este servicio.
  if not public.profesional_ofrece_servicio(p_profesional_id, p_servicio_id) then
    raise exception 'Ese profesional no realiza este servicio';
  end if;

  -- Duracion efectiva: override del profesional por encima del catalogo.
  select d.activa, d.espera, d.extra
    into v_dur, v_espera, v_extra
  from public.duracion_efectiva_profesional(p_servicio_id, p_profesional_id, v_dur, v_espera, v_extra) d;

  if exists (select 1 from public.clientes where negocio_id = v_negocio
      and public.normalizar_telefono(telefono) = public.normalizar_telefono(p_telefono) and bloqueado = true) then
    raise exception 'No es posible completar la reserva online con estos datos. Por favor, contacta directamente con el salon.';
  end if;

  if (select count(*) from public.citas c join public.clientes cl on cl.id = c.cliente_id
      where c.negocio_id = v_negocio and public.normalizar_telefono(cl.telefono) = public.normalizar_telefono(p_telefono)
        and c.estado in ('pendiente','confirmada') and c.inicio > now()) >= 3 then
    raise exception 'Ya tienes varias citas pendientes. Para mas reservas, contacta con el salon.';
  end if;

  if v_canal = 'web' and (select count(*) from public.citas where negocio_id = v_negocio and canal = 'web' and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'La reserva online no esta disponible en este momento. Llama al salon, por favor.';
  end if;

  v_total := v_dur + v_espera + v_extra;
  v_fin_activa := p_inicio + make_interval(mins => v_dur);
  v_fin_espera := p_inicio + make_interval(mins => v_dur + v_espera);
  v_fin := p_inicio + make_interval(mins => v_total);

  perform public.validar_reserva(v_negocio, array[p_servicio_id], p_profesional_id, p_inicio);

  select id into v_cliente from public.clientes where negocio_id = v_negocio
    and public.normalizar_telefono(telefono) = public.normalizar_telefono(p_telefono) limit 1;

  if v_cliente is null then
    insert into public.clientes (
      negocio_id, nombre, telefono, email,
      consiente_ia, consiente_ia_origen, consiente_ia_fecha
    )
    values (
      v_negocio,
      left(trim(p_nombre), 120),
      trim(p_telefono),
      left(nullif(trim(p_email), ''), 200),
      p_consiente_ia,
      case when p_consiente_ia then 'portal' else null end,
      case when p_consiente_ia then now() else null end
    )
    returning id into v_cliente;
  else
    update public.clientes
       set consiente_ia = p_consiente_ia,
           consiente_ia_origen = 'portal',
           consiente_ia_fecha = now()
     where id = v_cliente
       and (consiente_ia is distinct from p_consiente_ia or consiente_ia_origen is null);
  end if;

  v_nivel_sin_deposito := coalesce((public.obtener_nivel_cliente(v_cliente)->'nivel'->>'sin_deposito')::boolean, false);

  if v_nivel_sin_deposito then
    v_deposito := 0;
  else
    if v_prepago then
      if v_prepago_fijo is not null and v_prepago_fijo > 0 then v_deposito := v_prepago_fijo;
      elsif v_prepago_pct is not null and v_prepago_pct > 0 then v_deposito := round(coalesce(v_precio, 0) * v_prepago_pct / 100.0, 2);
      end if;
    end if;

    if coalesce((select (config->>'depositoDinamicoActivo')::boolean from public.negocio_config where negocio_id = v_negocio), false) then
      declare v_tier text; v_factor numeric; v_uf int; v_ua int;
      begin
        select coalesce((config->>'depositoFactorRiesgo')::numeric, 2), coalesce((config->>'depositoUmbralFiableCompletadas')::int, 3), coalesce((config->>'depositoUmbralAltoNoShows')::int, 2)
          into v_factor, v_uf, v_ua from public.negocio_config where negocio_id = v_negocio;
        v_tier := public.perfil_riesgo_cliente(v_cliente, coalesce(v_uf,3), coalesce(v_ua,2));
        if v_tier = 'exento' then v_deposito := 0;
        elsif v_tier = 'riesgo' then v_deposito := least(round(v_deposito * coalesce(v_factor,2), 2), coalesce(v_precio,0));
        elsif v_tier = 'alto' then v_deposito := coalesce(v_precio, 0);
        end if;
      end;
    end if;
  end if;

  -- En modo manual el salon confirma cada cita: nace pendiente aunque no haya senal.
  v_estado := case
    when v_deposito > 0 or (select r.confirmacion_manual from public.reglas_reserva(v_negocio) r) then 'pendiente'
    else 'confirmada'
  end;

  begin
    insert into public.citas (negocio_id, profesional_id, servicio_id, cliente_id, inicio, fin, fin_activa, fin_espera,
      estado, canal, notas, deposito_requerido, deposito_pagado, deposito_importe, confirmado_por_cliente,
      consentimiento_datos, consentimiento_at)
    values (v_negocio, p_profesional_id, p_servicio_id, v_cliente, p_inicio, v_fin, v_fin_activa, v_fin_espera,
      v_estado, v_canal, left(nullif(trim(p_notas), ''), 500), (v_deposito > 0), false, nullif(v_deposito, 0), true,
      true, now())
    returning id into v_cita;
  exception when exclusion_violation then
    -- Dos reservas a la vez: el candado de BD es la ultima palabra, y la clienta no lee SQL.
    raise exception 'El hueco ya esta ocupado';
  end;

  return jsonb_build_object('cita_id', v_cita, 'cliente_id', v_cliente, 'estado', v_estado, 'canal', v_canal,
    'deposito_requerido', (v_deposito > 0), 'deposito_importe', v_deposito, 'inicio', p_inicio, 'fin', v_fin);
end;
$$;

CREATE OR REPLACE FUNCTION "public"."crear_cita_publica"("p_slug" "text", "p_servicio_id" "uuid", "p_profesional_id" "uuid", "p_inicio" timestamp with time zone, "p_nombre" "text", "p_telefono" "text", "p_email" "text" DEFAULT NULL::"text", "p_notas" "text" DEFAULT NULL::"text", "p_consiente_ia" boolean DEFAULT false, "p_captcha_token" "text" DEFAULT NULL::"text", "p_canal" "text" DEFAULT 'web'::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_negocio text;
  v_captcha_exigido boolean;
  v_ip text;
  v_publica boolean := coalesce(auth.role(), '') = 'anon';
  v_canal text := case when coalesce(auth.role(), '') = 'anon' then 'web'
                       when p_canal in ('web','whatsapp','agente_voz','asistente_ia') then p_canal
                       else 'web' end;
begin
  select negocio_id, coalesce(captcha_activo, false)
    into v_negocio, v_captcha_exigido
  from public.negocio_portal
  where slug = p_slug and portal_activo = true;

  if v_negocio is null then raise exception 'Portal no disponible'; end if;

  if v_publica then
    v_ip := public.request_ip();
    if not public.rate_limit_ok('crear_cita_publica_ip', v_ip, 5, interval '1 minute') then
      raise exception 'Demasiados intentos desde esta conexión. Por favor, espera un minuto o contacta con el salón.';
    end if;
    if v_captcha_exigido then
      if p_captcha_token is null or length(trim(p_captcha_token)) = 0 then
        raise exception 'La verificación de seguridad es obligatoria. Por favor, inténtalo de nuevo.';
      end if;
      if not public.consumir_captcha_token(p_captcha_token) then
        raise exception 'La verificación de seguridad ha caducado o no es válida. Por favor, inténtalo de nuevo.';
      end if;
    end if;
  end if;

  -- El token ya se ha consumido aquí. La interna recibe NULL para no consumirlo dos veces.
  return public.crear_cita_publica_interna(
    p_slug, p_servicio_id, p_profesional_id, p_inicio, p_nombre, p_telefono,
    p_email, p_notas, p_consiente_ia, null, v_canal
  );
end;
$$;

CREATE OR REPLACE FUNCTION "public"."crear_cita_publica_cadena"("p_slug" "text", "p_servicio_ids" "uuid"[], "p_profesional_id" "uuid", "p_inicio" timestamp with time zone, "p_nombre" "text", "p_telefono" "text", "p_email" "text" DEFAULT NULL::"text", "p_notas" "text" DEFAULT NULL::"text", "p_consiente_ia" boolean DEFAULT false, "p_captcha_token" "text" DEFAULT NULL::"text", "p_canal" "text" DEFAULT 'web'::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_negocio text; v_tz text := 'Europe/Madrid'; v_canal text;
  v_ip text; v_tel_clean text;
  v_cliente uuid; v_grupo uuid := gen_random_uuid();
  v_cursor timestamptz; v_fin_cadena timestamptz;
  v_precio_total numeric := 0; v_deposito numeric := 0; v_estado text;
  v_nivel_sin_deposito boolean := false;
  v_primera uuid := null; v_orden int := 0;
  v_sid uuid;
  v_dur int; v_espera int; v_extra int; v_min_ant int;
  v_precio numeric; v_prepago boolean; v_prepago_pct numeric; v_prepago_fijo numeric;
  v_fin_activa timestamptz; v_fin_espera timestamptz; v_fin timestamptz;
  v_cita uuid;
  v_tramos jsonb := '[]'::jsonb;
begin
  if p_servicio_ids is null or array_length(p_servicio_ids, 1) is null then
    raise exception 'Indica al menos un servicio.';
  end if;
  if array_length(p_servicio_ids, 1) > 4 then
    raise exception 'Demasiados servicios en una misma reserva. Llama al salon, por favor.';
  end if;

  v_canal := case when p_canal in ('web','whatsapp','agente_voz','asistente_ia') then p_canal else 'web' end;

  select negocio_id into v_negocio
    from public.negocio_portal
   where slug = p_slug and portal_activo = true;
  if v_negocio is null then raise exception 'Portal no disponible'; end if;
  v_tz := public.zona_negocio(v_negocio);

  if v_canal = 'web' then
    v_ip := public.request_ip();
    if not public.rate_limit_ok('crear_cita_publica_ip', v_ip, 5, interval '1 minute') then
      raise exception 'Demasiados intentos desde esta conexión. Por favor, espera un minuto o contacta con el salón.';
    end if;
  end if;

  if p_captcha_token is not null and length(trim(p_captcha_token)) > 0 then
    if not public.consumir_captcha_token(p_captcha_token) then
      raise exception 'La verificación de seguridad ha caducado o no es válida. Por favor, inténtalo de nuevo.';
    end if;
  end if;

  if coalesce(length(trim(p_nombre)), 0) < 2 then raise exception 'Indica tu nombre.'; end if;

  v_tel_clean := regexp_replace(coalesce(p_telefono, ''), '[^0-9]', '', 'g');
  if coalesce(length(public.normalizar_telefono(p_telefono)), 0) < 7 or length(v_tel_clean) < 8 then
    raise exception 'Indica un teléfono móvil válido para la confirmación de la cita.';
  end if;

  if not exists (select 1 from public.profesionales
                  where id = p_profesional_id and negocio_id = v_negocio and activo = true) then
    raise exception 'Profesional no valido';
  end if;

  if exists (select 1 from public.clientes where negocio_id = v_negocio
      and public.normalizar_telefono(telefono) = public.normalizar_telefono(p_telefono)
      and bloqueado = true) then
    raise exception 'No es posible completar la reserva online con estos datos. Por favor, contacta directamente con el salon.';
  end if;

  if (select count(*) from public.citas c join public.clientes cl on cl.id = c.cliente_id
      where c.negocio_id = v_negocio
        and public.normalizar_telefono(cl.telefono) = public.normalizar_telefono(p_telefono)
        and c.estado in ('pendiente','confirmada') and c.inicio > now()) >= 3 then
    raise exception 'Ya tienes varias citas pendientes. Para mas reservas, contacta con el salon.';
  end if;

  if v_canal = 'web' and (select count(*) from public.citas
                           where negocio_id = v_negocio and canal = 'web'
                             and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'La reserva online no esta disponible en este momento. Llama al salon, por favor.';
  end if;

  v_cursor := p_inicio;
  foreach v_sid in array p_servicio_ids loop
    select duracion_activa_min, coalesce(duracion_espera_min,0), coalesce(duracion_activa_extra_min,0),
           coalesce(min_antelacion_min,0), precio
      into v_dur, v_espera, v_extra, v_min_ant, v_precio
      from public.servicios
     where id = v_sid and negocio_id = v_negocio and reservable_online = true and activo = true;
    if v_dur is null then raise exception 'Servicio no reservable'; end if;

    if not public.profesional_ofrece_servicio(p_profesional_id, v_sid) then
      raise exception 'Ese profesional no realiza uno de los servicios elegidos';
    end if;

    select d.activa, d.espera, d.extra into v_dur, v_espera, v_extra
      from public.duracion_efectiva_profesional(v_sid, p_profesional_id, v_dur, v_espera, v_extra) d;

    v_fin := v_cursor + make_interval(mins => v_dur + v_espera + v_extra);

    v_precio_total := v_precio_total + coalesce(v_precio, 0);
    v_cursor := v_fin;
  end loop;
  v_fin_cadena := v_cursor;

  perform public.validar_reserva(v_negocio, p_servicio_ids, p_profesional_id, p_inicio);

  select id into v_cliente from public.clientes
   where negocio_id = v_negocio
     and public.normalizar_telefono(telefono) = public.normalizar_telefono(p_telefono) limit 1;

  if v_cliente is null then
    insert into public.clientes (negocio_id, nombre, telefono, email,
      consiente_ia, consiente_ia_origen, consiente_ia_fecha)
    values (v_negocio, left(trim(p_nombre), 120), trim(p_telefono),
      left(nullif(trim(p_email), ''), 200), p_consiente_ia,
      case when p_consiente_ia then 'portal' else null end,
      case when p_consiente_ia then now() else null end)
    returning id into v_cliente;
  else
    update public.clientes
       set consiente_ia = p_consiente_ia, consiente_ia_origen = 'portal', consiente_ia_fecha = now()
     where id = v_cliente
       and (consiente_ia is distinct from p_consiente_ia or consiente_ia_origen is null);
  end if;

  v_nivel_sin_deposito := coalesce(
    (public.obtener_nivel_cliente(v_cliente)->'nivel'->>'sin_deposito')::boolean, false);

  if not v_nivel_sin_deposito then
    select bool_or(coalesce(prepago_requerido,false)),
           max(prepago_porcentaje), max(prepago_cantidad_fija)
      into v_prepago, v_prepago_pct, v_prepago_fijo
      from public.servicios where id = any(p_servicio_ids);

    if v_prepago then
      if v_prepago_fijo is not null and v_prepago_fijo > 0 then
        v_deposito := v_prepago_fijo;
      elsif v_prepago_pct is not null and v_prepago_pct > 0 then
        v_deposito := round(v_precio_total * v_prepago_pct / 100.0, 2);
      end if;
    end if;

    if coalesce((select (config->>'depositoDinamicoActivo')::boolean
                   from public.negocio_config where negocio_id = v_negocio), false) then
      declare v_tier text; v_factor numeric; v_uf int; v_ua int;
      begin
        select coalesce((config->>'depositoFactorRiesgo')::numeric, 2),
               coalesce((config->>'depositoUmbralFiableCompletadas')::int, 3),
               coalesce((config->>'depositoUmbralAltoNoShows')::int, 2)
          into v_factor, v_uf, v_ua
          from public.negocio_config where negocio_id = v_negocio;
        v_tier := public.perfil_riesgo_cliente(v_cliente, coalesce(v_uf,3), coalesce(v_ua,2));
        if v_tier = 'exento' then v_deposito := 0;
        elsif v_tier = 'riesgo' then
          v_deposito := least(round(v_deposito * coalesce(v_factor,2), 2), v_precio_total);
        elsif v_tier = 'alto' then v_deposito := v_precio_total;
        end if;
      end;
    end if;
  end if;

  v_estado := case
    when v_deposito > 0 or (select r.confirmacion_manual from public.reglas_reserva(v_negocio) r) then 'pendiente'
    else 'confirmada'
  end;

  v_cursor := p_inicio;
  foreach v_sid in array p_servicio_ids loop
    select duracion_activa_min, coalesce(duracion_espera_min,0), coalesce(duracion_activa_extra_min,0)
      into v_dur, v_espera, v_extra
      from public.servicios where id = v_sid;
    select d.activa, d.espera, d.extra into v_dur, v_espera, v_extra
      from public.duracion_efectiva_profesional(v_sid, p_profesional_id, v_dur, v_espera, v_extra) d;

    v_fin_activa := v_cursor + make_interval(mins => v_dur);
    v_fin_espera := v_cursor + make_interval(mins => v_dur + v_espera);
    v_fin        := v_cursor + make_interval(mins => v_dur + v_espera + v_extra);

    insert into public.citas (negocio_id, profesional_id, servicio_id, cliente_id, inicio, fin,
      fin_activa, fin_espera, estado, canal, notas, deposito_requerido, deposito_pagado,
      deposito_importe, confirmado_por_cliente, consentimiento_datos, consentimiento_at,
      grupo_id, orden_en_grupo)
    values (v_negocio, p_profesional_id, v_sid, v_cliente, v_cursor, v_fin,
      v_fin_activa, v_fin_espera, v_estado, v_canal,
      case when v_orden = 0 then left(nullif(trim(p_notas), ''), 500) else null end,
      (v_orden = 0 and v_deposito > 0), false,
      case when v_orden = 0 then nullif(v_deposito, 0) else null end,
      true, true, now(), v_grupo, v_orden)
    returning id into v_cita;

    if v_primera is null then v_primera := v_cita; end if;
    v_tramos := v_tramos || jsonb_build_object('cita_id', v_cita, 'servicio_id', v_sid,
                                               'inicio', v_cursor, 'fin', v_fin);
    v_orden := v_orden + 1;
    v_cursor := v_fin;
  end loop;

  return jsonb_build_object(
    'cita_id', v_primera, 'grupo_id', v_grupo, 'cliente_id', v_cliente,
    'estado', v_estado, 'canal', v_canal, 'tramos', v_tramos,
    'deposito_requerido', (v_deposito > 0), 'deposito_importe', v_deposito,
    'precio_total', v_precio_total, 'inicio', p_inicio, 'fin', v_fin_cadena);
end;
$$;

CREATE OR REPLACE FUNCTION "public"."modificar_cita_publica"("p_slug" "text", "p_cita_id" "uuid", "p_telefono" "text", "p_nuevo_inicio" timestamp with time zone, "p_nuevo_profesional_id" "uuid" DEFAULT NULL::"uuid", "p_canal" "text" DEFAULT 'web'::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_negocio    text;
  v_cita       record;
  v_prof       uuid;
  v_dur        int;
  v_espera     int;
  v_extra      int;
  v_total      int;
  v_min_ant    int;
  v_fin        timestamptz;
  v_fin_activa timestamptz;
  v_fin_espera timestamptz;
  v_tz         text := 'Europe/Madrid';
begin
  select negocio_id into v_negocio
  from public.negocio_portal
  where slug = p_slug and portal_activo = true;
  if v_negocio is null then raise exception 'Portal no disponible'; end if;
  v_tz := public.zona_negocio(v_negocio);

  select c.id, c.estado, c.inicio, c.servicio_id, c.profesional_id
    into v_cita
  from public.citas c
  join public.clientes cl on cl.id = c.cliente_id
  where c.id = p_cita_id and c.negocio_id = v_negocio
    and public.normalizar_telefono(cl.telefono) = public.normalizar_telefono(p_telefono);
  if v_cita.id is null then raise exception 'Cita no encontrada'; end if;
  if v_cita.estado not in ('pendiente','confirmada') then raise exception 'La cita no se puede modificar'; end if;
  if v_cita.inicio <= now() then raise exception 'La cita ya ha pasado'; end if;

  v_prof := coalesce(p_nuevo_profesional_id, v_cita.profesional_id);

  select duracion_activa_min, coalesce(duracion_espera_min,0), coalesce(duracion_activa_extra_min,0), coalesce(min_antelacion_min,0)
    into v_dur, v_espera, v_extra, v_min_ant
  from public.servicios
  where id = v_cita.servicio_id and negocio_id = v_negocio;
  if v_dur is null then raise exception 'Servicio no valido'; end if;

  if not exists (
    select 1 from public.profesionales
    where id = v_prof and negocio_id = v_negocio and activo = true
  ) then raise exception 'Profesional no valido'; end if;

  -- Override activo = false: ese profesional no realiza este servicio.
  if not public.profesional_ofrece_servicio(v_prof, v_cita.servicio_id) then
    raise exception 'Ese profesional no realiza este servicio';
  end if;

  -- Duracion efectiva: al cambiar de profesional el bloque se recalcula con SU duracion.
  select d.activa, d.espera, d.extra
    into v_dur, v_espera, v_extra
  from public.duracion_efectiva_profesional(v_cita.servicio_id, v_prof, v_dur, v_espera, v_extra) d;

  v_total      := v_dur + v_espera + v_extra;
  v_fin_activa := p_nuevo_inicio + make_interval(mins => v_dur);
  v_fin_espera := p_nuevo_inicio + make_interval(mins => v_dur + v_espera);
  v_fin        := p_nuevo_inicio + make_interval(mins => v_total);

  perform public.validar_reserva(v_negocio, array[v_cita.servicio_id], v_prof, p_nuevo_inicio, p_cita_id);

  update public.citas
    set inicio = p_nuevo_inicio,
        fin = v_fin,
        fin_activa = v_fin_activa,
        fin_espera = v_fin_espera,
        profesional_id = v_prof,
        confirmacion_enviada = false,
        recordatorio_enviado = false,
        modificado_at = now()
  where id = p_cita_id;

  return jsonb_build_object(
    'ok', true,
    'cita_id', p_cita_id,
    'inicio', p_nuevo_inicio,
    'fin', v_fin,
    'profesional_id', v_prof
  );
end;
$$;

CREATE OR REPLACE FUNCTION "public"."crear_cita_publica_grupo_interna"("p_slug" "text", "p_inicio" timestamp with time zone, "p_reservante_nombre" "text", "p_reservante_telefono" "text", "p_reservante_email" "text", "p_asistentes" "jsonb", "p_consentimiento_datos" boolean DEFAULT true, "p_captcha_token" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_negocio text;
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
$$;

CREATE OR REPLACE FUNCTION "public"."crear_cita_publica_grupo"("p_slug" "text", "p_inicio" timestamp with time zone, "p_reservante_nombre" "text", "p_reservante_telefono" "text", "p_reservante_email" "text", "p_asistentes" "jsonb", "p_consentimiento_datos" boolean DEFAULT true, "p_captcha_token" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_negocio text;
  v_captcha_exigido boolean;
  v_ip text;
  v_publica boolean := coalesce(auth.role(), '') = 'anon';
begin
  select negocio_id, coalesce(captcha_activo, false)
    into v_negocio, v_captcha_exigido
  from public.negocio_portal
  where slug = p_slug and portal_activo = true;

  if v_negocio is null then raise exception 'Portal no disponible'; end if;

  if v_publica then
    v_ip := public.request_ip();
    if not public.rate_limit_ok('crear_cita_publica_ip', v_ip, 5, interval '1 minute') then
      raise exception 'Demasiados intentos desde esta conexion. Por favor, espera un minuto o contacta con el salon.';
    end if;
    if v_captcha_exigido then
      if p_captcha_token is null or length(trim(p_captcha_token)) = 0 then
        raise exception 'La verificacion de seguridad es obligatoria. Por favor, intentalo de nuevo.';
      end if;
      if not public.consumir_captcha_token(p_captcha_token) then
        raise exception 'La verificacion de seguridad ha caducado o no es valida. Por favor, intentalo de nuevo.';
      end if;
    end if;
  end if;

  return public.crear_cita_publica_grupo_interna(
    p_slug, p_inicio, p_reservante_nombre, p_reservante_telefono, p_reservante_email,
    p_asistentes, p_consentimiento_datos, null
  );
end;
$$;

-- 6. Cada salon en su hora, tambien en los mensajes.

CREATE OR REPLACE FUNCTION "public"."_lista_espera_ofrecer"("p_oferta" "uuid", "p_cand" "uuid", "p_pide_senal" boolean, "p_ventana" integer) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  o public.lista_espera_ofertas;
  le public.lista_espera;
  v_cliente uuid;
  v_cita uuid;
  v_dep boolean;
  v_dep_cents int;
  v_salon text;
  v_servicio text;
begin
  select * into o from public.lista_espera_ofertas where id = p_oferta;
  select * into le from public.lista_espera where id = p_cand;

  v_cliente := le.cliente_id;
  if v_cliente is null then
    select id into v_cliente from public.clientes
      where negocio_id = o.negocio_id and telefono = le.telefono limit 1;
    if v_cliente is null then
      insert into public.clientes(negocio_id, nombre, telefono)
        values (o.negocio_id, coalesce(le.nombre, 'Cliente'), le.telefono) returning id into v_cliente;
    end if;
  end if;

  if coalesce(p_pide_senal, false) then
    v_dep_cents := public.deposito_dinamico_cents(v_cliente, o.servicio_id);
  else
    v_dep_cents := 0;
  end if;
  v_dep := v_dep_cents > 0;

  insert into public.citas(negocio_id, cliente_id, servicio_id, profesional_id, inicio, fin, fin_activa,
    fin_espera, estado, canal, es_oferta_espera, deposito_requerido, deposito_importe, deposito_pagado,
    confirmacion_enviada, senal_enviada, recordatorio_enviado)
  values (o.negocio_id, v_cliente, o.servicio_id, o.profesional_id, o.inicio, o.fin, o.fin_activa,
    o.fin_espera, 'pendiente', 'web', true, v_dep, nullif(v_dep_cents, 0) / 100.0, false, false, true, false)
  returning id into v_cita;

  update public.lista_espera_ofertas set candidato_cita_id = v_cita where id = p_oferta;
  update public.lista_espera set estado = 'avisado', avisado_at = now() where id = p_cand;

  select coalesce(nombre_publico, '') into v_salon from public.negocio_portal
    where negocio_id = o.negocio_id and portal_activo = true limit 1;
  select coalesce(nombre, '') into v_servicio from public.servicios where id = o.servicio_id;

  insert into public.lista_espera_avisos(negocio_id, lista_espera_id, cita_id, telefono, nombre, salon,
    servicio, fecha, hora, ventana_texto, template, estado)
  values (o.negocio_id, p_cand, v_cita, le.telefono, split_part(coalesce(le.nombre, ''), ' ', 1), v_salon,
    v_servicio, to_char(o.inicio at time zone public.zona_negocio(o.negocio_id), 'DD/MM'),
    to_char(o.inicio at time zone public.zona_negocio(o.negocio_id), 'HH24:MI'),
    public._lista_espera_ventana_texto(p_ventana), 'aviso_lista_espera', 'pendiente');
end;
$$;

CREATE OR REPLACE FUNCTION "public"."avisar_lista_espera_candidata"("p_lista_espera_id" "uuid", "p_cita_origen_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_negocio text;
  v_le public.lista_espera;
  v_cita public.citas;
  v_servicio_nombre text;
  v_profesional_nombre text;
  v_salon text;
  v_ventana integer := 30; -- ventana por defecto en minutos
  v_cita_oferta uuid;
  v_cliente uuid;
begin
  -- Derivar negocio_id del usuario autenticado (multi-tenant estricto)
  v_negocio := (select negocio_id from public.profiles where id = auth.uid());
  if v_negocio is null then
    return jsonb_build_object('ok', false, 'error', 'usuario_sin_negocio');
  end if;

  -- Obtener la lista de espera
  select * into v_le from public.lista_espera
    where id = p_lista_espera_id and negocio_id = v_negocio and estado = 'esperando';
  if not found then
    return jsonb_build_object('ok', false, 'error', 'candidata_no_encontrada_o_no_disponible');
  end if;

  -- Obtener la cita origen (hueco liberado)
  select * into v_cita from public.citas
    where id = p_cita_origen_id and negocio_id = v_negocio and estado = 'cancelada';
  if not found then
    return jsonb_build_object('ok', false, 'error', 'cita_origen_no_encontrada');
  end if;

  -- Obtener metadatos para el aviso
  select coalesce(nombre, '') into v_servicio_nombre
    from public.servicios where id = coalesce(v_le.servicio_id, v_cita.servicio_id);
  select coalesce(nombre, '') into v_profesional_nombre
    from public.profesionales where id = coalesce(v_le.profesional_id, v_cita.profesional_id);
  select coalesce(nombre_publico, '') into v_salon
    from public.negocio_portal
    where negocio_id = v_negocio and portal_activo = true limit 1;

  -- Cliente: el de la lista, o find-or-create por telefono
  v_cliente := v_le.cliente_id;
  if v_cliente is null then
    select id into v_cliente from public.clientes
      where negocio_id = v_negocio and telefono = v_le.telefono limit 1;
    if v_cliente is null then
      insert into public.clientes(negocio_id, nombre, telefono)
        values (v_negocio, coalesce(v_le.nombre, 'Cliente'), v_le.telefono) returning id into v_cliente;
    end if;
  end if;

  -- Crear cita tentativa (oferta)
  insert into public.citas(negocio_id, cliente_id, servicio_id, profesional_id, inicio, fin, fin_activa,
    fin_espera, estado, canal, es_oferta_espera, deposito_requerido, deposito_pagado,
    confirmacion_enviada, senal_enviada, recordatorio_enviado)
  values (v_negocio, v_cliente, v_cita.servicio_id, v_cita.profesional_id, v_cita.inicio, v_cita.fin,
    v_cita.fin_activa, v_cita.fin_espera, 'pendiente', 'ia', true, false, false, false, true, false)
  returning id into v_cita_oferta;

  -- Marcar la lista de espera como avisada
  update public.lista_espera
    set estado = 'avisado', avisado_at = now()
    where id = p_lista_espera_id;

  -- Crear el aviso pendiente (outbox para el motor n8n de Alexandro)
  insert into public.lista_espera_avisos(negocio_id, lista_espera_id, cita_id, telefono, nombre, salon,
    servicio, fecha, hora, ventana_texto, template, estado)
  values (v_negocio, p_lista_espera_id, v_cita_oferta, v_le.telefono,
    split_part(coalesce(v_le.nombre, ''), ' ', 1), v_salon, v_servicio_nombre,
    to_char(v_cita.inicio at time zone public.zona_negocio(v_negocio), 'DD/MM'),
    to_char(v_cita.inicio at time zone public.zona_negocio(v_negocio), 'HH24:MI'),
    public._lista_espera_ventana_texto(v_ventana), 'aviso_lista_espera', 'pendiente');

  return jsonb_build_object(
    'ok', true,
    'lista_espera_id', p_lista_espera_id,
    'cita_oferta_id', v_cita_oferta,
    'mensaje', 'Aviso encolado para envio por WhatsApp',
    'aviso_pendiente', true
  );
end;
$$;

CREATE OR REPLACE FUNCTION "public"."proponer_cambio_cita"("p_cita_id" "uuid", "p_inicio_propuesto" timestamp with time zone, "p_margen_reaccion_min" integer DEFAULT 120) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_cita        record;
  v_negocio     text;
  v_dur         interval;
  v_fin_nuevo   timestamptz;
  v_expira      timestamptz;
  v_bloqueo_id  uuid;
  v_propuesta   uuid;
  v_slug        text;
  v_salon       text;
  v_servicio    text;
  v_telefono    text;
  v_nombre      text;
begin
  select c.*, cl.telefono as cl_telefono, cl.nombre as cl_nombre
    into v_cita
  from public.citas c
  left join public.clientes cl on cl.id = c.cliente_id
  where c.id = p_cita_id;
  if v_cita.id is null then
    return jsonb_build_object('ok', false, 'error', 'La cita ya no existe');
  end if;
  if v_cita.estado not in ('pendiente','confirmada') then
    return jsonb_build_object('ok', false, 'error', 'La cita no esta activa');
  end if;

  v_negocio := v_cita.negocio_id;
  v_dur := v_cita.fin - v_cita.inicio;
  v_fin_nuevo := p_inicio_propuesto + v_dur;

  if p_inicio_propuesto >= v_cita.inicio then
    return jsonb_build_object('ok', false, 'error', 'La hora propuesta no adelanta la cita');
  end if;

  if p_inicio_propuesto < now() + make_interval(mins => greatest(p_margen_reaccion_min, 0)) then
    return jsonb_build_object(
      'ok', false,
      'error', format('No da tiempo: la hora nueva tiene que estar al menos a %s min vista', p_margen_reaccion_min)
    );
  end if;

  v_telefono := v_cita.cl_telefono;
  if v_telefono is null or length(trim(v_telefono)) < 6 then
    return jsonb_build_object('ok', false, 'error', 'Esta cita no tiene telefono al que avisar', 'sin_telefono', true);
  end if;

  v_expira := least(
    now() + make_interval(mins => greatest(p_margen_reaccion_min, 0)),
    p_inicio_propuesto - make_interval(mins => greatest(p_margen_reaccion_min, 0))
  );
  if v_expira <= now() then
    v_expira := now() + interval '15 minutes';
  end if;

  insert into public.bloqueos_profesional (profesional_id, negocio_id, inicio, fin, tipo, motivo)
  values (
    v_cita.profesional_id, v_negocio, p_inicio_propuesto, v_fin_nuevo,
    'reserva_temporal',
    'Hueco reservado a la espera de que el cliente conteste'
  )
  returning id into v_bloqueo_id;

  insert into public.citas_propuestas_cambio (
    negocio_id, cita_id, profesional_id, inicio_actual, inicio_propuesto,
    expira_at, bloqueo_id, creada_por
  ) values (
    v_negocio, p_cita_id, v_cita.profesional_id, v_cita.inicio, p_inicio_propuesto,
    v_expira, v_bloqueo_id, auth.uid()
  )
  returning id into v_propuesta;

  select np.slug, coalesce(np.nombre_publico, np.slug) into v_slug, v_salon
  from public.negocio_portal np where np.negocio_id = v_negocio;

  select s.nombre into v_servicio from public.servicios s where s.id = v_cita.servicio_id;
  v_nombre := coalesce(v_cita.cl_nombre, 'Hola');

  insert into public.lista_espera_avisos (
    negocio_id, cita_id, propuesta_id, telefono, nombre, salon, servicio,
    fecha, hora, ventana_texto, template
  ) values (
    v_negocio, p_cita_id, v_propuesta, v_telefono, v_nombre, v_salon, v_servicio,
    to_char(p_inicio_propuesto at time zone public.zona_negocio(v_cita.negocio_id), 'DD/MM/YYYY'),
    to_char(p_inicio_propuesto at time zone public.zona_negocio(v_cita.negocio_id), 'HH24:MI'),
    public._lista_espera_ventana_texto(
      greatest(1, (extract(epoch from (v_expira - now())) / 60)::int)
    ),
    'propuesta_cambio_cita'
  );

  return jsonb_build_object(
    'ok', true,
    'propuesta_id', v_propuesta,
    'expira_at', v_expira,
    'slug', v_slug
  );
end;
$$;

CREATE OR REPLACE FUNCTION "public"."responder_propuesta_cambio"("p_slug" "text", "p_propuesta_id" "uuid", "p_telefono" "text", "p_acepta" boolean) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_negocio text;
  v_p       record;
  v_cita    record;
  v_delta   interval;
  v_tel_ok  boolean;
begin
  select negocio_id into v_negocio
  from public.negocio_portal where slug = p_slug and portal_activo = true;
  if v_negocio is null then
    return jsonb_build_object('ok', false, 'error', 'Portal no disponible');
  end if;

  select * into v_p from public.citas_propuestas_cambio
  where id = p_propuesta_id and negocio_id = v_negocio;
  if v_p.id is null then
    return jsonb_build_object('ok', false, 'error', 'Propuesta no encontrada');
  end if;
  if v_p.estado <> 'pendiente' then
    return jsonb_build_object('ok', false, 'error', 'Esta propuesta ya no esta activa', 'estado', v_p.estado);
  end if;
  if v_p.expira_at <= now() then
    return jsonb_build_object('ok', false, 'error', 'La propuesta ha caducado');
  end if;

  select c.*, cl.telefono as cl_telefono into v_cita
  from public.citas c
  left join public.clientes cl on cl.id = c.cliente_id
  where c.id = v_p.cita_id;
  if v_cita.id is null then
    return jsonb_build_object('ok', false, 'error', 'La cita ya no existe');
  end if;

  v_tel_ok := v_cita.cl_telefono is not null
              and public.normalizar_telefono(v_cita.cl_telefono)
                  = public.normalizar_telefono(p_telefono);
  if not v_tel_ok then
    return jsonb_build_object('ok', false, 'error', 'No hemos podido verificar tu telefono');
  end if;

  if v_cita.inicio <> v_p.inicio_actual then
    update public.citas_propuestas_cambio
      set estado = 'cancelada', respondida_at = now() where id = v_p.id;
    delete from public.bloqueos_profesional where id = v_p.bloqueo_id;
    return jsonb_build_object('ok', false, 'error', 'La cita ha cambiado desde que te lo propusimos');
  end if;

  if not p_acepta then
    update public.citas_propuestas_cambio
      set estado = 'rechazada', respondida_at = now() where id = v_p.id;
    delete from public.bloqueos_profesional where id = v_p.bloqueo_id;
    return jsonb_build_object('ok', true, 'aceptada', false);
  end if;

  v_delta := v_p.inicio_propuesto - v_cita.inicio;

  delete from public.bloqueos_profesional where id = v_p.bloqueo_id;

  update public.citas set
    inicio     = inicio + v_delta,
    fin        = fin + v_delta,
    fin_activa = case when fin_activa is null then null else fin_activa + v_delta end,
    fin_espera = case when fin_espera is null then null else fin_espera + v_delta end
  where id = v_cita.id;

  update public.citas_propuestas_cambio
    set estado = 'aceptada', respondida_at = now() where id = v_p.id;

  insert into public.lista_espera_avisos (
    negocio_id, cita_id, propuesta_id, telefono, nombre, salon, servicio,
    fecha, hora, template
  )
  select v_negocio, v_cita.id, v_p.id, p_telefono,
         coalesce(cl.nombre, 'Hola'),
         coalesce(np.nombre_publico, np.slug),
         s.nombre,
         to_char(v_p.inicio_propuesto at time zone public.zona_negocio(v_negocio), 'DD/MM/YYYY'),
         to_char(v_p.inicio_propuesto at time zone public.zona_negocio(v_negocio), 'HH24:MI'),
         'propuesta_cambio_aplicada'
  from public.negocio_portal np
  left join public.clientes cl on cl.id = v_cita.cliente_id
  left join public.servicios s on s.id = v_cita.servicio_id
  where np.negocio_id = v_negocio;

  return jsonb_build_object('ok', true, 'aceptada', true, 'inicio', v_p.inicio_propuesto);
end;
$$;

CREATE OR REPLACE FUNCTION "public"."candidatos_para_hueco"("p_cita_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  with h as (select negocio_id, servicio_id, profesional_id, inicio from public.citas where id = p_cita_id)
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', le.id, 'nombre', le.nombre, 'telefono', le.telefono, 'prioridad', le.prioridad,
    'servicio_id', le.servicio_id, 'profesional_id', le.profesional_id, 'franja', le.franja,
    'nota', le.nota, 'created_at', le.created_at
  ) order by le.prioridad desc, le.created_at asc), '[]'::jsonb)
  from public.lista_espera le, h
  where le.negocio_id = h.negocio_id
    and le.estado = 'esperando'
    and (le.servicio_id is null or le.servicio_id = h.servicio_id)
    and (le.profesional_id is null or le.profesional_id = h.profesional_id)
    and (le.franja = 'cualquiera' or le.franja =
         case when extract(hour from h.inicio at time zone public.zona_negocio(h.negocio_id)) < 14 then 'manana' else 'tarde' end)
    and (le.desde is null or (h.inicio at time zone public.zona_negocio(h.negocio_id))::date >= le.desde)
    and (le.hasta is null or (h.inicio at time zone public.zona_negocio(h.negocio_id))::date <= le.hasta);
$$;

CREATE OR REPLACE FUNCTION "public"."matching_lista_espera"("p_cita_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_cita public.citas;
  v_negocio text;
  v_candidata public.lista_espera;
  v_servicio_nombre text;
  v_profesional_nombre text;
  v_num_citas bigint;
  v_gasto_total numeric;
begin
  select * into v_cita from public.citas where id = p_cita_id and estado = 'cancelada';
  if not found then
    return jsonb_build_object('ok', false, 'error', 'cita_no_encontrada_o_no_cancelada');
  end if;
  v_negocio := (select negocio_id from public.profiles where id = auth.uid());
  if v_negocio is null then
    return jsonb_build_object('ok', false, 'error', 'usuario_sin_negocio');
  end if;
  if v_cita.negocio_id <> v_negocio then
    return jsonb_build_object('ok', false, 'error', 'cita_de_otro_negocio');
  end if;
  select le.* into v_candidata from public.lista_espera le
  where le.negocio_id = v_negocio and le.estado = 'esperando'
    and (le.servicio_id is null or le.servicio_id = v_cita.servicio_id)
    and (le.profesional_id is null or le.profesional_id = v_cita.profesional_id)
    and (le.franja = 'cualquiera' or le.franja =
         case when extract(hour from v_cita.inicio at time zone public.zona_negocio(v_cita.negocio_id)) < 14 then 'manana' else 'tarde' end)
    and (le.desde is null or (v_cita.inicio at time zone public.zona_negocio(v_cita.negocio_id))::date >= le.desde)
    and (le.hasta is null or (v_cita.inicio at time zone public.zona_negocio(v_cita.negocio_id))::date <= le.hasta)
    and le.telefono is not null and length(trim(le.telefono)) >= 6
  order by le.prioridad desc, le.created_at asc
  limit 1;
  if v_candidata is null then
    return jsonb_build_object('ok', true, 'candidata', null, 'mensaje', 'No hay candidatas compatibles en lista de espera');
  end if;
  select coalesce(nombre, '') into v_servicio_nombre
    from public.servicios where id = coalesce(v_candidata.servicio_id, v_cita.servicio_id);
  select coalesce(nombre, '') into v_profesional_nombre
    from public.profesionales where id = coalesce(v_candidata.profesional_id, v_cita.profesional_id);
  select coalesce(count(*), 0) into v_num_citas
    from public.citas
    where negocio_id = v_negocio
      and cliente_id = v_candidata.cliente_id
      and estado in ('confirmada', 'completada', 'cobrada');
  -- gasto acumulado real: cobros.total_cents (antes: precio_cobrado, inexistente)
  select coalesce(sum(total_cents), 0) into v_gasto_total
    from public.cobros
    where negocio_id = v_negocio
      and cliente_id = v_candidata.cliente_id;
  return jsonb_build_object(
    'ok', true,
    'candidata', jsonb_build_object(
      'lista_espera_id', v_candidata.id,
      'cliente_id', v_candidata.cliente_id,
      'nombre', v_candidata.nombre,
      'telefono', v_candidata.telefono,
      'servicio_id', v_candidata.servicio_id,
      'servicio_nombre', v_servicio_nombre,
      'profesional_id', v_candidata.profesional_id,
      'profesional_nombre', v_profesional_nombre,
      'franja', v_candidata.franja,
      'nota', v_candidata.nota,
      'prioridad', v_candidata.prioridad,
      'created_at', v_candidata.created_at,
      'fidelidad_citas', v_num_citas,
      'gasto_acumulado', v_gasto_total
    ),
    'cita_origen', jsonb_build_object(
      'id', v_cita.id,
      'servicio_id', v_cita.servicio_id,
      'profesional_id', v_cita.profesional_id,
      'inicio', v_cita.inicio,
      'fin', v_cita.fin
    ),
    'mensaje', 'Candidata compatible encontrada'
  );
end;
$$;

CREATE OR REPLACE FUNCTION "public"."_lista_espera_mejor_candidato"("p_negocio" "text", "p_servicio" "uuid", "p_profesional" "uuid", "p_inicio" timestamp with time zone, "p_avisados" "uuid"[]) RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select le.id from public.lista_espera le
  where le.negocio_id = p_negocio and le.estado = 'esperando'
    and (le.servicio_id is null or le.servicio_id = p_servicio)
    and (le.profesional_id is null or le.profesional_id = p_profesional)
    and (le.franja = 'cualquiera' or le.franja =
         case when extract(hour from p_inicio at time zone public.zona_negocio(p_negocio)) < 14 then 'manana' else 'tarde' end)
    and (le.desde is null or (p_inicio at time zone public.zona_negocio(p_negocio))::date >= le.desde)
    and (le.hasta is null or (p_inicio at time zone public.zona_negocio(p_negocio))::date <= le.hasta)
    and le.telefono is not null and length(trim(le.telefono)) >= 6
    and not (le.id = any(coalesce(p_avisados, array[]::uuid[])))
  order by le.prioridad desc, le.created_at asc
  limit 1;
$$;

CREATE OR REPLACE FUNCTION "public"."citas_por_confirmar_telefono"("p_telefono" "text") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'cita_id',     x.id,
    'salon',       x.salon,
    'servicio',    x.servicio,
    'profesional', x.profesional,
    'fecha',       to_char(x.inicio at time zone public.zona_negocio(x.negocio_id), 'DD/MM'),
    'hora',        to_char(x.inicio at time zone public.zona_negocio(x.negocio_id), 'HH24:MI')
  ) order by x.inicio), '[]'::jsonb)
  from (
    select c.id, c.inicio, c.negocio_id,
           coalesce(np.nombre_publico, '')  as salon,
           coalesce(s.nombre, '')           as servicio,
           coalesce(pr.nombre, '')          as profesional
    from public.citas c
    join public.clientes cl on cl.id = c.cliente_id
    left join public.negocio_portal np on np.negocio_id = c.negocio_id
    left join public.servicios s       on s.id  = c.servicio_id
    left join public.profesionales pr  on pr.id = c.profesional_id
    where c.inicio > now()
      and c.inicio < now() + interval '60 days'
      and coalesce(c.confirmada_cliente, false) = false
      and c.estado in ('pendiente', 'confirmada')
      and not (coalesce(c.deposito_requerido, false) and not coalesce(c.deposito_pagado, false))
      and public.normalizar_telefono(cl.telefono) = public.normalizar_telefono(p_telefono)
    order by c.inicio
    limit 5
  ) x;
$$;

CREATE OR REPLACE FUNCTION "public"."notificaciones_pendientes"("p_limit" integer DEFAULT 50, "p_recordatorio_horas" integer DEFAULT 24) RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  with base as (
    select c.id as cita_id, 'senal'::text as tipo, 'enlace_pago_senal'::text as template,
           c.inicio, c.cliente_id, c.servicio_id, c.profesional_id, c.negocio_id, 0 as prio
    from public.citas c
    where c.estado = 'pendiente' and c.deposito_requerido = true and c.deposito_pagado = false
      and c.senal_enviada is not true and c.inicio > now()
      and c.negocio_id <> 'demo_salon_001'
    union all
    select c.id, 'retraso', 'aviso_retraso',
           c.inicio, c.cliente_id, c.servicio_id, c.profesional_id, c.negocio_id, 1
    from public.citas c
    where c.retraso_aviso_pendiente = true and c.inicio > now()
      and c.negocio_id <> 'demo_salon_001'
      and c.estado not in ('cancelada','completada')
    union all
    -- Una por clienta: la mas proxima. Las demas del mismo lote las marca
    -- marcar_notificacion_enviada al enviar esta.
    select * from (
      select distinct on (c.cliente_id)
             c.id, 'confirmacion', 'confirmacion_citas',
             c.inicio, c.cliente_id, c.servicio_id, c.profesional_id, c.negocio_id, 2
      from public.citas c
      where c.estado in ('pendiente','confirmada') and c.confirmacion_enviada = false and c.inicio > now()
        and c.negocio_id <> 'demo_salon_001'
        and not (coalesce(c.deposito_requerido, false) and not coalesce(c.deposito_pagado, false))
      order by c.cliente_id, c.inicio
    ) una_por_clienta
    union all
    select c.id, 'recordatorio', 'recordatorio_cita',
           c.inicio, c.cliente_id, c.servicio_id, c.profesional_id, c.negocio_id, 3
    from public.citas c
    left join public.negocio_config nc on nc.negocio_id = c.negocio_id
    where c.estado in ('pendiente','confirmada') and c.recordatorio_enviado = false
      and c.negocio_id <> 'demo_salon_001'
      and not (coalesce(c.deposito_requerido, false) and not coalesce(c.deposito_pagado, false))
      and c.inicio > now()
      and c.inicio <= now() + make_interval(hours =>
            greatest(coalesce((nc.config->>'notifRecordatorioHoras')::int, p_recordatorio_horas, 24), 1))
      -- La confirmacion ya cae dentro de la ventana: el recordatorio sobra (ver cabecera).
      and not (
        coalesce((nc.config->>'notifConfirmacionActiva')::boolean, true)
        and (
          c.confirmacion_enviada = false
          or exists (
            select 1 from public.whatsapp_eventos e
            where e.cita_id = c.id and e.tipo = 'confirmacion' and e.evento = 'enviado'
              and e.created_at > c.inicio - make_interval(hours =>
                    greatest(coalesce((nc.config->>'notifRecordatorioHoras')::int, p_recordatorio_horas, 24), 1))
          )
        )
      )
    union all
    select c.id, 'resena', 'peticion_resena',
           c.inicio, c.cliente_id, c.servicio_id, c.profesional_id, c.negocio_id, 4
    from public.citas c
    where c.estado = 'completada' and c.resena_enviada is not true
      and c.negocio_id <> 'demo_salon_001'
      and c.fin > now() - interval '7 days'
  ),
  rows as (
    select b.cita_id, b.negocio_id, b.tipo, b.template, b.inicio, b.prio, b.servicio_id,
           cl.telefono,
           coalesce(nullif(split_part(btrim(coalesce(cl.nombre, '')), ' ', 1), ''), 'cliente') as nombre,
           coalesce(
             nullif(btrim(np.nombre_publico), ''),
             (select nullif(btrim(p.nombre_negocio), '') from public.profiles p
               where p.id = public.titular_del_negocio(b.negocio_id)),
             'tu salón'
           ) as salon,
           coalesce(nullif(btrim(s.nombre), ''), 'tu cita') as servicio,
           coalesce(nullif(btrim(pr.nombre), ''), 'el equipo') as profesional,
           np.slug
    from base b
    join public.clientes cl on cl.id = b.cliente_id
    join public.negocio_portal np on np.negocio_id = b.negocio_id and np.portal_activo = true
    left join public.servicios s on s.id = b.servicio_id
    left join public.profesionales pr on pr.id = b.profesional_id
    left join public.negocio_config nc on nc.negocio_id = b.negocio_id
    where cl.telefono is not null and length(trim(cl.telefono)) >= 6
      and b.negocio_id <> 'demo_salon_001'
      and (
        (b.tipo = 'senal'        and coalesce((nc.config->>'notifSenalActiva')::boolean, true))
        or (b.tipo = 'retraso'      and coalesce((nc.config->>'notifRetrasoActiva')::boolean, true))
        or (b.tipo = 'confirmacion' and coalesce((nc.config->>'notifConfirmacionActiva')::boolean, true))
        or (b.tipo = 'recordatorio' and coalesce((nc.config->>'notifRecordatorioActiva')::boolean, true))
        or (b.tipo = 'resena'       and coalesce((nc.config->>'notifResenaActiva')::boolean, true))
      )
      and not (
        b.tipo in ('recordatorio','resena')
        and coalesce((nc.config->>'notifNoMolestar')::boolean, false)
        and case
          when coalesce((nc.config->>'notifNoMolestarInicio')::time, '22:00') <=
               coalesce((nc.config->>'notifNoMolestarFin')::time, '08:00')
            then (now() at time zone public.zona_negocio(nc.negocio_id))::time >= coalesce((nc.config->>'notifNoMolestarInicio')::time, '22:00')
             and (now() at time zone public.zona_negocio(nc.negocio_id))::time <  coalesce((nc.config->>'notifNoMolestarFin')::time, '08:00')
          else (now() at time zone public.zona_negocio(nc.negocio_id))::time >= coalesce((nc.config->>'notifNoMolestarInicio')::time, '22:00')
            or (now() at time zone public.zona_negocio(nc.negocio_id))::time <  coalesce((nc.config->>'notifNoMolestarFin')::time, '08:00')
        end
      )
    order by b.prio, b.inicio
    limit greatest(p_limit, 1)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'cita_id', cita_id,
    'tipo', tipo,
    'template', template,
    'telefono', telefono,
    'nombre', nombre,
    'salon', salon,
    'servicio', servicio,
    'profesional', profesional,
    'fecha', to_char(inicio at time zone public.zona_negocio(negocio_id), 'DD/MM'),
    'hora', to_char(inicio at time zone public.zona_negocio(negocio_id), 'HH24:MI'),
    'slug', slug,
    'importe_cents', case when tipo = 'senal' then importe_senal_servicio(servicio_id) else null end,
    'pago_token', case when tipo = 'senal' then (
        select e.token from public.cita_pago_enlaces e
        where e.cita_id = rows.cita_id and e.expira_at > now()
        order by e.created_at desc limit 1
      ) else null end
  )), '[]'::jsonb)
  from rows;
$$;

CREATE OR REPLACE FUNCTION "public"."vigilancia_bd_invariantes"() RETURNS TABLE("clave" "text", "nivel" "text", "ambito" "text", "titulo" "text", "detalle" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  k_corte constant timestamptz := '2026-08-31 21:00:00+00';
  k_corte_agenda constant timestamptz := '2026-08-31 22:00:00+00';
BEGIN
  RETURN QUERY
  WITH candado AS (
    SELECT pg_get_constraintdef(c.oid) AS def
    FROM pg_constraint c
    WHERE c.conrelid = 'public.citas'::regclass
      AND c.conname = 'citas_solape_profesional_excl'
  ),
  control AS (
    SELECT
      (SELECT count(*) FROM candado) = 1
        AS existe,
      coalesce((SELECT position('ventanas_ocupadas' IN def) > 0 FROM candado), false)
        AS mide_por_ocupacion,
      ((SELECT substring(def FROM '''([0-9]{4}-[0-9]{2}-[0-9]{2} [^'']*)''::timestamp with time zone') FROM candado))::timestamptz
        IS NOT DISTINCT FROM k_corte_agenda
        AS mismo_corte,
      NOT EXISTS (
        SELECT 1 FROM public.citas c2
        WHERE c2.estado IN ('pendiente', 'confirmada')
          AND c2.grupo_id IS NULL
          AND c2.profesional_id IS NOT NULL
          AND c2.ventanas_ocupadas IS NULL
      ) AS todas_selladas,
      coalesce((SELECT position('solape_forzado' IN def) > 0 FROM candado), false)
        AS exime_forzados
  )
  SELECT
    'bd-invariantes/agenda-vigilante-ciego',
    'bloqueante',
    'coherencia',
    'El vigilante de solapes de agenda se ha quedado ciego',
    'El vector 1 de vigilancia_bd_invariantes() mide los solapes con la misma nocion de '
    || '"ocupado" que el candado citas_solape_profesional_excl, y uno de sus controles ha '
    || 'caido. Mientras esto salga, un cero de bd-invariantes/agenda-solapada NO significa '
    || 'que no haya dobles reservas: significa que nadie esta mirando. Arreglar el control, '
    || 'nunca quitarlo. Los cinco deberian dar true: '
    || 'el_candado_existe=' || c.existe
    || ', sigue_midiendo_por_ocupacion=' || c.mide_por_ocupacion
    || ', mismo_corte_que_el_vigilante=' || c.mismo_corte
    || ', todas_las_citas_selladas=' || c.todas_selladas
    || ', exime_solapes_forzados=' || c.exime_forzados
    || '. Si ha caido "todas_las_citas_selladas", hay citas vivas con ventanas_ocupadas NULL: como NULL && x '
    || 'es NULL y no false, esas citas desaparecen del recuento sin ruido. Lo escribe el '
    || 'trigger trg_citas_sellar_ventanas en cada insert y cada update; si falta, mirar ese '
    || 'trigger antes que nada. Si ha caido "exime_solapes_forzados", el candado ya no '
    || 'reconoce citas.solape_forzado y la funcion de forzar un solape esta muerta: quien '
    || 'acepte el aviso recibira un 23P01 igual, y en pantalla parecera un bug del formulario.'
  FROM control c
  WHERE NOT (c.existe AND c.mide_por_ocupacion AND c.mismo_corte AND c.todas_selladas AND c.exime_forzados);

  RETURN QUERY
  SELECT
    'bd-invariantes/agenda-solapada:' || s.negocio_id,
    'bloqueante',
    'coherencia',
    s.negocio_id || ': ' || s.pares || ' par(es) de citas con el trabajo solapado',
    'Hay ' || s.pares || ' pares de citas vivas del mismo profesional cuyas VENTANAS DE '
    || 'TRABAJO se pisan (los reposos no cuentan: encajar ahi a otra clienta es correcto). '
    || 'Al menos una de cada par es posterior al 31 ago 2026, que es cuando entro el candado '
    || 'citas_solape_profesional_excl, asi que esto no es deuda historica: o el candado se ha '
    || 'caido, o el par esta A CABALLO del corte --una cita anterior y una posterior-- que es '
    || 'el unico solape que el candado no puede rechazar, porque la fila vieja no esta en su '
    || 'indice parcial. Ninguna de las dos esta marcada como solape_forzado, asi que no es '
    || 'deliberado. Mirar las dos citas y mover una: son dos clientas a la misma hora con '
    || 'la misma persona.'
  FROM (
    SELECT a.negocio_id, count(*) AS pares
    FROM public.citas a
    JOIN public.citas b
      ON a.profesional_id = b.profesional_id
     AND a.id < b.id
     AND a.estado IN ('pendiente', 'confirmada') AND b.estado IN ('pendiente', 'confirmada')
     AND a.grupo_id IS NULL AND b.grupo_id IS NULL
     AND a.profesional_id IS NOT NULL AND b.profesional_id IS NOT NULL
     AND a.solape_forzado IS NOT TRUE AND b.solape_forzado IS NOT TRUE
     AND a.ventanas_ocupadas && b.ventanas_ocupadas
    WHERE a.inicio >= k_corte_agenda OR b.inicio >= k_corte_agenda
    GROUP BY a.negocio_id
  ) s;

  RETURN QUERY
  SELECT
    'bd-invariantes/agenda-solapada-historica:' || s.negocio_id,
    'aviso',
    'coherencia',
    s.negocio_id || ': ' || s.pares || ' par(es) de citas solapadas anteriores al 31 ago 2026',
    'Hay ' || s.pares || ' pares de citas vivas con el trabajo solapado, las dos ANTERIORES '
    || 'al candado citas_solape_profesional_excl (31 ago 2026). Quedan exentas por decision de '
    || 'producto --el candado tiene esa misma fecha de corte-- y son la carrera del portal y '
    || 'las migraciones a mano de entonces. Deuda congelada: el trinquete solo baja. Si este '
    || 'numero SUBE, alguien esta insertando citas con fecha antigua y hay que mirar quien.'
  FROM (
    SELECT a.negocio_id, count(*) AS pares
    FROM public.citas a
    JOIN public.citas b
      ON a.profesional_id = b.profesional_id
     AND a.id < b.id
     AND a.estado IN ('pendiente', 'confirmada') AND b.estado IN ('pendiente', 'confirmada')
     AND a.grupo_id IS NULL AND b.grupo_id IS NULL
     AND a.profesional_id IS NOT NULL AND b.profesional_id IS NOT NULL
     AND a.ventanas_ocupadas && b.ventanas_ocupadas
    WHERE a.inicio < k_corte_agenda AND b.inicio < k_corte_agenda
    GROUP BY a.negocio_id
  ) s;

  RETURN QUERY
  SELECT
    'bd-invariantes/agenda-solape-forzado:' || s.negocio_id,
    'aviso',
    'coherencia',
    s.negocio_id || ': ' || s.citas || ' cita(s) con solape forzado a proposito',
    'Hay ' || s.citas || ' citas marcadas como solape_forzado: el salon eligio pisar otra cita '
    || 'aceptando el aviso. NO es un error y no hay nada que arreglar. Se lista porque es el '
    || 'unico punto del producto donde dos clientas comparten profesional a la misma hora, y '
    || 'porque un numero que crece de golpe significa una de dos cosas: que el aviso dejo de '
    || 'avisar, o que alguien esta forzando por sistema para esquivar la agenda. Cada una tiene '
    || 'su evento en eventos_negocio (tipo=solape_forzado) con quien y cuando.'
  FROM (
    SELECT c.negocio_id, count(*) AS citas
    FROM public.citas c
    WHERE c.solape_forzado IS TRUE
      AND c.estado <> 'cancelada'
    GROUP BY c.negocio_id
  ) s;

  RETURN QUERY
  SELECT
    'bd-invariantes/bono-negativo:' || b.id::text,
    'bloqueante',
    'coherencia',
    'Bono con ' || b.sesiones_disponibles || ' sesiones disponibles (' || b.negocio_id || ')',
    'El bono ' || b.id || ' tiene sesiones_disponibles=' || b.sesiones_disponibles
    || ' sobre ' || b.sesiones_totales || ' vendidas. Se consumieron mas sesiones de las que habia: '
    || 'una clienta pago por sesiones que el sistema conto por debajo de cero. Hay que reconstruir '
    || 'el saldo desde bono_sesiones y auditar las consumiciones.'
  FROM public.bonos b
  WHERE b.sesiones_disponibles < 0;

  RETURN QUERY
  SELECT
    'bd-invariantes/bono-sobrado:' || b.id::text,
    'aviso',
    'coherencia',
    'Bono con mas disponibles (' || b.sesiones_disponibles || ') que vendidas (' || b.sesiones_totales || ')',
    'El bono ' || b.id || ' tiene mas sesiones disponibles que totales: alguien edito a mano o el '
    || 'regalo de sesiones no paso por la columna total. Inofensivo para la clienta, pero el dato '
    || 'no cuadra y los informes de bonos vendidos mienten.'
  FROM public.bonos b
  WHERE b.sesiones_disponibles > b.sesiones_totales;

  RETURN QUERY
  SELECT
    'bd-invariantes/caja-descuadrada:' || c.id::text,
    'bloqueante',
    'coherencia',
    'Cobro ' || c.id || ' descuadrado por ' ||
      abs(coalesce(c.efectivo_cents,0) + coalesce(c.datafono_cents,0)
        + coalesce(c.online_cents,0) + coalesce(c.bizum_cents,0)
        - c.total_cents) || ' cent',
    'El cobro ' || c.id || ' (' || c.negocio_id || ') no cumple el invariante de caja: '
    || 'efectivo + datafono + online + bizum = total_cents (el total ya incluye la '
    || 'propina; tolerancia 1 cent). Un cobro que no suma malmete el arqueo del dia '
    || 'y la base imponible de VeriFactu. Es POSTERIOR al arreglo del generador, '
    || 'asi que viene de codigo nuevo: mirar quien inserto ese cobro.'
  FROM public.cobros c
  WHERE c.created_at >= k_corte
    AND abs(coalesce(c.efectivo_cents,0) + coalesce(c.datafono_cents,0)
          + coalesce(c.online_cents,0) + coalesce(c.bizum_cents,0)
          - c.total_cents) > 1;

  RETURN QUERY
  SELECT
    'bd-invariantes/caja-descuadrada-historica:' || s.negocio_id,
    'aviso',
    'coherencia',
    s.negocio_id || ': ' || s.n || ' cobro(s) descuadrado(s) anteriores al 31 ago 2026',
    'Hay ' || s.n || ' cobros que no cumplen el invariante de caja y son ANTERIORES al arreglo '
    || 'del generador de la demo (31 ago 2026). No se pueden corregir ni borrar: '
    || 'cobros_prevent_financial_updates lo impide (Ley Antifraude 11/2021), y esta bien que lo '
    || 'impida. Quedan como deuda congelada: el trinquete solo puede bajar. Si este numero SUBE, '
    || 'es que alguien ha insertado cobros con fecha antigua.'
  FROM (
    SELECT c.negocio_id, count(*) AS n
    FROM public.cobros c
    WHERE c.created_at < k_corte
      AND abs(coalesce(c.efectivo_cents,0) + coalesce(c.datafono_cents,0)
            + coalesce(c.online_cents,0) + coalesce(c.bizum_cents,0)
            - c.total_cents) > 1
    GROUP BY c.negocio_id
  ) s;

  RETURN;
END;
$$;


-- 7. El candado cuenta lo mismo que la disponibilidad: una cita que ya acabo o a la que no vinieron
-- no ocupa. Antes el portal ofrecia ese hueco y al reservar saltaba un error de SQL.
alter table public.citas drop constraint citas_solape_profesional_excl;
alter table public.citas add constraint citas_solape_profesional_excl
  exclude using gist (profesional_id with =, ventanas_ocupadas with &&)
  where (estado in ('pendiente', 'confirmada') and grupo_id is null and profesional_id is not null
         and solape_forzado is not true and inicio >= '2026-08-31 22:00:00+00'::timestamptz);

comment on constraint citas_solape_profesional_excl on public.citas is
  'Dos citas del mismo profesional no pueden solapar sus ventanas de TRABAJO. Los reposos no cuentan: '
  'encajar otra clienta en el reposo de un tinte es el producto. Solo citan las vivas: lo que ya acabo '
  'o a lo que no vinieron deja libre el hueco, igual que en slots_portal().';

-- 8. Permisos. Se fian de su parametro a proposito: solo las llaman otras definer.
revoke all on function public.zona_negocio(text) from public, anon, authenticated;
revoke all on function public.reglas_reserva(text) from public, anon, authenticated;
revoke all on function public.ventanas_servicios(uuid, uuid[], boolean, int) from public, anon, authenticated;
revoke all on function public.hueco_libre(uuid, timestamptz, int4range[], int, boolean, int, uuid) from public, anon, authenticated;
revoke all on function public.recursos_libres(text, uuid[], uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.slots_portal(text, uuid[], date, date, uuid) from public, anon, authenticated;
revoke all on function public.reposo_en_slot(uuid, timestamptz, int) from public, anon, authenticated;
revoke all on function public.validar_reserva(text, uuid[], uuid, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.zona_negocio(text) to service_role;
grant execute on function public.reglas_reserva(text) to service_role;
grant execute on function public.ventanas_servicios(uuid, uuid[], boolean, int) to service_role;
grant execute on function public.hueco_libre(uuid, timestamptz, int4range[], int, boolean, int, uuid) to service_role;
grant execute on function public.recursos_libres(text, uuid[], uuid, timestamptz) to service_role;
grant execute on function public.slots_portal(text, uuid[], date, date, uuid) to service_role;
grant execute on function public.reposo_en_slot(uuid, timestamptz, int) to service_role;
grant execute on function public.validar_reserva(text, uuid[], uuid, timestamptz, uuid) to service_role;

notify pgrst, 'reload schema';
