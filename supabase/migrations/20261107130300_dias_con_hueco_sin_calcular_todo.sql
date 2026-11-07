-- Saber que dias tienen hueco no exige calcular todos los huecos.
--
-- portal_dias_disponibles enumeraba cada hora de cada profesional durante 60 dias, unos 10.000
-- hueco_libre por llamada, para quedarse solo con la fecha. Tarda de 0,3 a 1,2 s, y con la base
-- cargada paso de los 3 s que tiene anon: el 7 nov 2026 una llamada acabo en 500 y el portal se
-- quedo sin calendario. EXISTS para en el primer hueco de cada dia.
--
-- Misma consulta que slots_portal: si cambia una, cambia la otra.
create or replace function public.dias_con_hueco(
  p_negocio_id text, p_servicios uuid[], p_desde date, p_hasta date, p_profesional_id uuid default null)
returns setof date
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
  with profs as materialized (
    select pr.id, w.rangos, w.total as t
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
  )
  select d.d
    from dias d
   where exists (
     select 1
       from profs p
       join public.horarios_profesional h on h.profesional_id = p.id and h.dia_semana = extract(dow from d.d)::int
      cross join lateral generate_series(
        d.d + h.hora_inicio,
        d.d + h.hora_fin - make_interval(mins => p.t),
        make_interval(mins => r.paso_min)) g(ts)
      where (g.ts at time zone r.zona) >= now() + make_interval(mins => v_min_ant)
        and public.hueco_libre(p.id, g.ts at time zone r.zona, p.rangos, p.t, r.aprovecha_reposo, r.margen_reposo_min)
        and (not coalesce(v_recursos, false)
             or public.recursos_libres(p_negocio_id, p_servicios, p.id, g.ts at time zone r.zona)))
   order by d.d;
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
  select d from public.dias_con_hueco(v_negocio, array[p_servicio_id], v_hoy,
                                      v_hoy + least(greatest(coalesce(p_dias, 21), 1), 120) - 1, p_profesional_id) d;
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
  select d from public.dias_con_hueco(v_negocio, p_servicio_ids, v_hoy,
                                      v_hoy + least(greatest(coalesce(p_dias, 21), 1), 120) - 1, p_profesional_id) d;
end;
$fn$;

revoke all on function public.dias_con_hueco(text, uuid[], date, date, uuid) from public, anon, authenticated;

notify pgrst, 'reload schema';
