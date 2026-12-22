-- Red a domicilio: una barberia da su sello a barberos que van a casa (22 dic 2026)
--
-- Que es. Un negocio (el que da el sello) prueba a barberos que trabajan por su cuenta. Quien lo
-- tiene sale en una pagina publica por codigo postal, y se le reserva en su propio portal. Mecha no
-- cobra el corte ni pone el precio: cada barbero pone el suyo y cobra el. La cuota de la red la cobra
-- quien da el sello, fuera de Mecha y con su enlace de pago; aqui solo se apunta quien la paga.
--
-- Nace apagada: sin una fila en red_certificadores, que solo crea el staff, no hay red y ningun
-- negocio ve nada nuevo.
--
-- Tablas:
--   red_certificadores  quien da el sello, y sus condiciones (cuota, prueba, enlace de pago, normas).
--   red_barberos        quien esta en que red y en que punto: pedido, formacion, con_sello, retirado.
--   red_reservas        las citas que ha traido la red. Solo esas cuentan para la cuota.
--   red_cuotas          periodos en los que un barbero ha pagado, con lo que valia la cuota entonces.
--   red_avisos          telefonos de quien no encontro a nadie en su zona. Se borran a los seis meses.
-- Todas con RLS y sin ninguna politica: solo se leen y se escriben por estas funciones.
--
-- Reglas que conviene no romper:
--   * Quien da el sello ve de cada barbero su contacto, su valoracion y cuantos clientes le ha traido
--     la red. Nunca su agenda ni los datos de sus clientes: trabaja por su cuenta.
--   * Quitar el sello saca de la lista. No toca la agenda, ni las citas, ni los clientes.
--   * Mientras esta en la red, la cuenta del barbero va incluida ('exenta') y es para una persona. Al
--     salir vuelve a 30 dias de prueba. Quien ya paga a Mecha no cambia.
--   * red_falta() es la unica que dice que le falta a alguien para salir en la lista: la usan la
--     pagina publica y el panel, para que no puedan decir cosas distintas.

-- ---------------------------------------------------------------------------
-- 1. Tablas
-- ---------------------------------------------------------------------------

create table public.red_certificadores (
  negocio_id text primary key,
  activa boolean not null default true,
  admite boolean not null default true,
  cuota_cents integer not null default 2900 check (cuota_cents between 0 and 50000),
  cuota_desde_cliente smallint not null default 3 check (cuota_desde_cliente between 0 and 50),
  prueba_cents integer not null default 4900 check (prueba_cents between 0 and 100000),
  enlace_pago text check (enlace_pago is null or (enlace_pago ~ '^https://[^[:space:]]+$' and char_length(enlace_pago) <= 400)),
  normas text check (normas is null or char_length(normas) <= 2000),
  max_barberos smallint not null default 30 check (max_barberos between 1 and 1000),
  mecha_pct smallint not null default 0 check (mecha_pct between 0 and 100),
  acceso_previo jsonb,
  creada_en timestamptz not null default now()
);
comment on table public.red_certificadores is
  'Negocios que dan su sello a barberos a domicilio. Solo los crea el staff (staff_red).';
comment on column public.red_certificadores.mecha_pct is
  'Parte de cada cuota que corresponde a Mecha. Solo la cambia el staff; cada periodo de red_cuotas guarda la de su momento.';

create table public.red_barberos (
  negocio_id text primary key,
  certificador text not null references public.red_certificadores(negocio_id) on delete cascade,
  estado text not null default 'pedido' check (estado in ('pedido', 'formacion', 'con_sello', 'retirado')),
  visible boolean not null default true,
  pedido_en timestamptz not null default now(),
  prueba_pedida_en timestamptz,
  sello_en timestamptz,
  retirado_en timestamptz,
  motivo text check (motivo is null or char_length(motivo) <= 300),
  sin_pagar_desde date,
  acceso_previo jsonb
);
create index red_barberos_certificador_idx on public.red_barberos (certificador, estado);
comment on column public.red_barberos.acceso_previo is
  'Lo que tenia su cuenta antes de ir incluida. Null si no se le toco: entonces al salir tampoco se le toca.';

create table public.red_reservas (
  cita_id uuid primary key references public.citas(id) on delete cascade,
  negocio_id text not null,
  certificador text not null,
  cliente_id uuid,
  de_la_red boolean not null,
  codigo_postal text,
  creada_en timestamptz not null default now()
);
create index red_reservas_negocio_idx on public.red_reservas (negocio_id);
comment on column public.red_reservas.de_la_red is
  'A esta persona la trajo la red. False si ya era cliente del barbero: esa no cuenta para la cuota.';

create table public.red_cuotas (
  id bigint generated always as identity primary key,
  negocio_id text not null,
  certificador text not null,
  desde date not null default current_date,
  hasta date,
  cuota_cents integer not null,
  mecha_pct smallint not null default 0,
  check (hasta is null or hasta >= desde)
);
create unique index red_cuotas_una_abierta_idx on public.red_cuotas (negocio_id) where hasta is null;

create table public.red_avisos (
  id uuid primary key default gen_random_uuid(),
  negocio_id text not null references public.red_certificadores(negocio_id) on delete cascade,
  codigo_postal text not null check (codigo_postal ~ '^[0-9]{5}$'),
  telefono text not null check (telefono ~ '^[0-9]{9,15}$'),
  acepta_en timestamptz not null default now(),
  avisado_en timestamptz,
  unique (negocio_id, codigo_postal, telefono)
);
comment on table public.red_avisos is
  'Quien pidio que le avisen cuando haya barbero en su codigo postal. Con permiso, y seis meses como mucho (retencion_tecnica).';

alter table public.red_certificadores enable row level security;
alter table public.red_barberos enable row level security;
alter table public.red_reservas enable row level security;
alter table public.red_cuotas enable row level security;
alter table public.red_avisos enable row level security;

do $bloque$
declare
  v_tabla text;
begin
  foreach v_tabla in array array['red_certificadores', 'red_barberos', 'red_reservas', 'red_cuotas', 'red_avisos'] loop
    execute format('revoke all on table public.%I from public, anon, authenticated', v_tabla);
    execute format('grant all on table public.%I to service_role', v_tabla);
    execute format(
      'create trigger trg_gate_suscripcion_exige_acceso before insert or update or delete on public.%I '
      'for each statement execute function public.exige_negocio_con_acceso()', v_tabla);
  end loop;
end;
$bloque$;

-- ---------------------------------------------------------------------------
-- 2. La cuenta mientras se esta en la red
-- ---------------------------------------------------------------------------

create function public.red_acceso_incluir(p_negocio_id text, p_una_persona boolean)
returns jsonb
language plpgsql
set search_path to 'public'
as $function$
declare
  v_titular uuid := public.titular_del_negocio(p_negocio_id);
  v_estado text;
  v_plan text;
begin
  select p.suscripcion_estado, p.plan into v_estado, v_plan from public.profiles p where p.id = v_titular;
  -- Quien paga a Mecha sigue pagando, y a quien ya iba incluido no hay nada que darle.
  if v_estado is null or v_estado not in ('prueba', 'caducada', 'cancelada') then return null; end if;

  perform set_config('mecha.identity_ctx', '1', true);
  update public.profiles
     set suscripcion_estado = 'exenta', plan = 'estudio', updated_at = now()
   where id = v_titular;
  perform public.sincronizar_plan_negocio(p_negocio_id);
  perform set_config('mecha.identity_ctx', '', true);

  if p_una_persona then
    insert into public.negocio_limites (negocio_id, max_profesionales, max_cuentas, nota)
    values (p_negocio_id, 1, 1, 'Red a domicilio: para una persona')
    on conflict (negocio_id) do nothing;
  end if;

  return jsonb_build_object('estado', v_estado, 'plan', v_plan);
end;
$function$;

create function public.red_acceso_devolver(p_negocio_id text)
returns void
language plpgsql
set search_path to 'public'
as $function$
begin
  perform set_config('mecha.identity_ctx', '1', true);
  update public.profiles
     set suscripcion_estado = 'prueba', trial_ends_at = now() + interval '30 days', updated_at = now()
   where id = public.titular_del_negocio(p_negocio_id) and suscripcion_estado = 'exenta';
  perform public.sincronizar_plan_negocio(p_negocio_id);
  perform set_config('mecha.identity_ctx', '', true);

  delete from public.negocio_limites
   where negocio_id = p_negocio_id and nota = 'Red a domicilio: para una persona';
end;
$function$;

-- Salga como salga (se va, se borra su cuenta o se borra la de quien da el sello), no se queda
-- incluido para siempre ni con una cuota abierta.
create function public.red_barbero_se_va()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  update public.red_cuotas set hasta = greatest(desde, current_date)
   where negocio_id = old.negocio_id and hasta is null;
  if old.acceso_previo is not null then
    perform public.red_acceso_devolver(old.negocio_id);
  end if;
  return old;
end;
$function$;

create trigger red_barbero_se_va before delete on public.red_barberos
  for each row execute function public.red_barbero_se_va();

-- ---------------------------------------------------------------------------
-- 3. Que le falta para salir, como va su cuota y quien sale
-- ---------------------------------------------------------------------------

create function public.red_falta(p_negocio_id text)
returns text[]
language sql
stable
set search_path to 'public'
as $function$
  select array_remove(array[
    case when not exists (select 1 from public.negocio_portal np
                           where np.negocio_id = p_negocio_id and np.portal_activo = true) then 'portal' end,
    case when not (d.activo and d.en_portal) then 'domicilio' end,
    -- Sin codigos el portal entiende «voy a cualquier sitio». En una lista por zonas eso no vale.
    case when cardinality(d.codigos) = 0 and jsonb_array_length(d.zonas) = 0 then 'zona' end,
    case when not exists (select 1 from public.servicios s
                           where s.negocio_id = p_negocio_id and s.activo = true and s.reservable_online = true
                             and coalesce(s.precio, 0) > 0 and not (s.id = any (d.sin_servicios))) then 'servicio' end,
    case when not exists (select 1 from public.horarios_profesional h
                            join public.profesionales pr on pr.id = h.profesional_id
                           where pr.negocio_id = p_negocio_id and pr.activo = true) then 'horario' end,
    -- El sello es de una persona. La barberia que lo da puede salir con su equipo.
    case when (select count(*) from public.profesionales pr where pr.negocio_id = p_negocio_id and pr.activo = true) > 1
          and not exists (select 1 from public.red_certificadores r where r.negocio_id = p_negocio_id) then 'persona' end
  ], null)
  from public.config_domicilio(p_negocio_id) d;
$function$;
comment on function public.red_falta(text) is
  'Lo que le falta a un barbero para salir en la lista publica. Vacio = nada. Unica fuente: la usan la pagina y el panel.';

-- gratis: aun no le ha traido los clientes acordados. toca: ya, y no consta que pague. paga: tiene un
-- periodo abierto. sin_pagar: quien da el sello lo ha marcado; a los quince dias deja de salir.
create function public.red_cuota_estado(p_negocio_id text)
returns table(clientes integer, fallidas integer, estado text, empieza date, paga_desde date, corta_el date)
language sql
stable
set search_path to 'public'
as $function$
  with b as (
    select rb.*, r.cuota_cents, r.cuota_desde_cliente
      from public.red_barberos rb join public.red_certificadores r on r.negocio_id = rb.certificador
     where rb.negocio_id = p_negocio_id
  ),
  visitas as (
    select rr.cliente_id, c.estado, (c.fin at time zone 'Europe/Madrid')::date as dia, c.fin
      from public.red_reservas rr join public.citas c on c.id = rr.cita_id
     where rr.negocio_id = p_negocio_id and rr.de_la_red and rr.cliente_id is not null
  ),
  primeras as (
    select v.cliente_id, min(v.dia) as dia, row_number() over (order by min(v.dia), v.cliente_id) as n
      from visitas v
     where v.estado not in ('cancelada', 'no_presentada') and v.fin < now()
     group by v.cliente_id
  ),
  x as (
    select b.*,
           case when b.cuota_desde_cliente = 0 then b.sello_en::date
                else (select p.dia from primeras p where p.n = b.cuota_desde_cliente) end as empieza,
           (select q.desde from public.red_cuotas q where q.negocio_id = b.negocio_id and q.hasta is null) as paga_desde
      from b
  )
  select (select count(*)::int from primeras),
         (select count(*)::int from visitas v where v.estado in ('cancelada', 'no_presentada')),
         case when x.certificador = x.negocio_id or x.cuota_cents = 0 then 'sin_cuota'
              when x.sin_pagar_desde is not null then 'sin_pagar'
              when x.paga_desde is not null then 'paga'
              when x.empieza is not null then 'toca'
              else 'gratis' end,
         x.empieza,
         x.paga_desde,
         x.sin_pagar_desde + 15
    from x;
$function$;

create function public.red_a_la_vista()
returns table(negocio_id text, certificador text)
language sql
stable
set search_path to 'public'
as $function$
  select b.negocio_id, b.certificador
    from public.red_barberos b
    join public.red_certificadores r on r.negocio_id = b.certificador and r.activa
   where b.estado = 'con_sello' and b.visible
     and (b.sin_pagar_desde is null or b.sin_pagar_desde + 15 > current_date)
     and public.negocio_con_acceso(b.negocio_id)
     and cardinality(public.red_falta(b.negocio_id)) = 0;
$function$;

-- ---------------------------------------------------------------------------
-- 4. Lo publico: buscar por codigo postal, dejar un aviso y reservar
-- ---------------------------------------------------------------------------

-- Sin codigo postal devuelve las redes abiertas y los codigos a los que ya va alguien. Con el, quien va.
-- Orden: primero quien antes tiene hueco. Nadie paga por salir antes, y la pagina lo dice.
create function public.red_buscar(p_cp text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_cp text := regexp_replace(coalesce(p_cp, ''), '\s', '', 'g');
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_lista jsonb := '[]'::jsonb;
  v_servicios jsonb;
  v_servicio uuid;
  v_dia date;
  v_hueco timestamptz;
  b record;
begin
  -- Cada busqueda calcula huecos de verdad: sin tope, un bucle la convierte en carga.
  if not public.rate_limit_ok('red_buscar', public.request_ip(), 40, interval '1 minute') then
    return jsonb_build_object('error', 'limite');
  end if;

  if v_cp = '' then
    return jsonb_build_object(
      'redes', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'nombre', coalesce(nullif(btrim(np.nombre_publico), ''), nullif(btrim(p.nombre_negocio), '')),
                 'logo', np.logo_url, 'admite', r.admite, 'cuota_cents', r.cuota_cents,
                 'cuota_desde_cliente', r.cuota_desde_cliente, 'prueba_cents', r.prueba_cents, 'normas', r.normas
               ) order by r.creada_en)
          from public.red_certificadores r
          left join public.negocio_portal np on np.negocio_id = r.negocio_id
          left join public.profiles p on p.id = public.titular_del_negocio(r.negocio_id)
         where r.activa), '[]'::jsonb),
      'codigos', coalesce((
        select jsonb_agg(distinct cp.codigo)
          from public.red_a_la_vista() v
         cross join lateral public.config_domicilio(v.negocio_id) d
         cross join lateral (
           select unnest(d.codigos) as codigo
           union
           select jsonb_array_elements_text(z->'codigos') from jsonb_array_elements(d.zonas) z
         ) cp), '[]'::jsonb));
  end if;

  if v_cp !~ '^(0[1-9]|[1-4][0-9]|5[0-2])[0-9]{3}$' then
    return jsonb_build_object('error', 'cp');
  end if;

  for b in
    select v.negocio_id, np.slug, np.nombre_publico, np.descripcion, np.logo_url,
           coalesce(nullif(btrim(nr.nombre_publico), ''), nullif(btrim(pr.nombre_negocio), '')) as sello,
           v.negocio_id = v.certificador as propia,
           vj.tarifa, vj.ida, vj.vuelta
      from public.red_a_la_vista() v
      join public.negocio_portal np on np.negocio_id = v.negocio_id
      left join public.negocio_portal nr on nr.negocio_id = v.certificador
      left join public.profiles pr on pr.id = public.titular_del_negocio(v.certificador)
     cross join lateral public.viaje_domicilio(v.negocio_id, v_cp) vj
     where vj.llega
     -- Si algun dia son mas de los que caben, cada dia entra primero uno distinto.
     order by md5(v.negocio_id || v_hoy::text)
     limit 15
  loop
    -- El corte manda: es lo que se busca aqui. Despues, lo mas barato.
    select jsonb_agg(jsonb_build_object('nombre', s.nombre, 'precio', s.precio, 'min', s.min) order by s.orden), min(s.id::text) filter (where s.orden = 1)
      into v_servicios, v_servicio
      from (
        select sv.id, sv.nombre, sv.precio,
               sv.duracion_activa_min + coalesce(sv.duracion_espera_min, 0) + coalesce(sv.duracion_activa_extra_min, 0) as min,
               row_number() over (order by (sv.nombre ilike '%corte%') desc, sv.precio, sv.nombre) as orden
          from public.servicios sv
         where sv.negocio_id = b.negocio_id and sv.activo = true and sv.reservable_online = true
           and coalesce(sv.precio, 0) > 0
           and not (sv.id = any ((select d.sin_servicios from public.config_domicilio(b.negocio_id) d)::uuid[]))
      ) s
     where s.orden <= 3;

    -- La primera hora libre casi siempre esta en los tres primeros dias: el resto, solo si hace falta.
    v_hueco := null;
    select min(d) into v_dia
      from public.dias_con_hueco(b.negocio_id, array[v_servicio], v_hoy, v_hoy + 2, null, true, b.ida, b.vuelta, null) d;
    if v_dia is null then
      select min(d) into v_dia
        from public.dias_con_hueco(b.negocio_id, array[v_servicio], v_hoy + 3, v_hoy + 14, null, true, b.ida, b.vuelta, null) d;
    end if;
    if v_dia is not null then
      select min(s.slot) into v_hueco
        from public.slots_portal(b.negocio_id, array[v_servicio], v_dia, v_dia, null, true, b.ida, b.vuelta, null) s;
    end if;

    v_lista := v_lista || jsonb_build_object(
      'slug', b.slug, 'nombre', b.nombre_publico, 'descripcion', b.descripcion,
      'foto', coalesce(b.logo_url, (select nf.url from public.negocio_fotos nf
                                     where nf.negocio_id = b.negocio_id order by nf.orden, nf.created_at limit 1)),
      'sello', b.sello, 'propia', b.propia, 'servicios', v_servicios, 'viaje', b.tarifa, 'hueco', v_hueco,
      'valoracion', (select round(avg(r.puntuacion)::numeric, 1) from public.resenas r where r.negocio_id = b.negocio_id and r.visible),
      'resenas', (select count(*) from public.resenas r where r.negocio_id = b.negocio_id and r.visible));
  end loop;

  return jsonb_build_object('cp', v_cp, 'barberos', coalesce((
    select jsonb_agg(x order by (x->>'hueco')::timestamptz nulls last, x->>'nombre') from jsonb_array_elements(v_lista) x), '[]'::jsonb));
end;
$function$;

create function public.red_avisame(p_cp text, p_telefono text, p_acepta boolean default false)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_cp text := regexp_replace(coalesce(p_cp, ''), '\s', '', 'g');
  v_tel text := public.normalizar_telefono(p_telefono);
  v_red text;
begin
  if not coalesce(p_acepta, false) then return jsonb_build_object('error', 'permiso'); end if;
  if v_cp !~ '^(0[1-9]|[1-4][0-9]|5[0-2])[0-9]{3}$' then return jsonb_build_object('error', 'cp'); end if;
  if coalesce(v_tel, '') !~ '^[0-9]{9,15}$' then return jsonb_build_object('error', 'telefono'); end if;

  select r.negocio_id into v_red from public.red_certificadores r where r.activa order by r.creada_en limit 1;
  if v_red is null then return jsonb_build_object('error', 'cerrada'); end if;

  if not public.rate_limit_ok('red_avisame_ip', public.request_ip(), 5, interval '1 hour')
     or not public.rate_limit_ok('red_avisame_tel', v_tel, 5, interval '1 day')
     or (select count(*) from public.red_avisos a where a.acepta_en > now() - interval '1 hour') >= 100 then
    return jsonb_build_object('error', 'limite');
  end if;

  insert into public.red_avisos (negocio_id, codigo_postal, telefono)
  values (v_red, v_cp, v_tel)
  on conflict (negocio_id, codigo_postal, telefono) do update set acepta_en = now(), avisado_en = null;
  return jsonb_build_object('ok', true);
end;
$function$;

-- La reserva es la de siempre: la hace crear_cita_publica_domicilio, con su captcha, sus limites y su
-- comprobacion del viaje. Aqui solo se apunta, en la misma transaccion, que la ha traido la red.
create function public.crear_cita_publica_red(
  p_slug text, p_servicio_ids uuid[], p_profesional_id uuid, p_inicio timestamptz, p_nombre text, p_telefono text,
  p_direccion text, p_codigo_postal text, p_email text default null, p_notas text default null,
  p_consiente_ia boolean default false, p_captcha_token text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_negocio text;
  v_red text;
  v_nuevo boolean;
  v_res jsonb;
begin
  select np.negocio_id, b.certificador into v_negocio, v_red
    from public.negocio_portal np
    left join public.red_barberos b on b.negocio_id = np.negocio_id and b.estado = 'con_sello'
   where np.slug = p_slug and np.portal_activo = true;

  if v_red is not null then
    -- Antes de crear: despues, la persona ya consta como clienta. Quien vino por la red sigue siendo
    -- de la red aunque su primera cita se cancelara.
    v_nuevo := not exists (
      select 1 from public.clientes c
       where c.negocio_id = v_negocio
         and public.normalizar_telefono(c.telefono) = public.normalizar_telefono(p_telefono)
         and not exists (select 1 from public.red_reservas r where r.negocio_id = v_negocio and r.cliente_id = c.id and r.de_la_red));
  end if;

  v_res := public.crear_cita_publica_domicilio(p_slug, p_servicio_ids, p_profesional_id, p_inicio, p_nombre, p_telefono,
                                               p_direccion, p_codigo_postal, p_email, p_notas, p_consiente_ia, p_captcha_token);
  if v_red is null then return v_res; end if;

  insert into public.red_reservas (cita_id, negocio_id, certificador, cliente_id, de_la_red, codigo_postal)
  select c.id, v_negocio, v_red, c.cliente_id, v_nuevo, left(upper(regexp_replace(p_codigo_postal, '\s', '', 'g')), 10)
    from public.citas c
   where c.id = coalesce(v_res->>'cita_id', v_res->'tramos'->0->>'cita_id')::uuid and c.negocio_id = v_negocio
  on conflict (cita_id) do nothing;
  return v_res;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 5. El panel: lo que ve cada uno
-- ---------------------------------------------------------------------------

-- Lo justo para saber si se ensena la entrada en Salon, y si hay algo esperando.
create function public.red_resumen()
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $function$
  with yo as (select public.my_negocio_id_text() as neg)
  select coalesce(
    (select jsonb_build_object('papel', 'barberia', 'esperan', (
              select count(*) from public.red_barberos b
               where b.certificador = r.negocio_id
                 and (b.estado = 'pedido' or (b.estado = 'formacion' and b.prueba_pedida_en is not null))))
       from public.red_certificadores r, yo where r.negocio_id = yo.neg and r.activa),
    (select jsonb_build_object('papel', 'barbero', 'estado', b.estado)
       from public.red_barberos b, yo where b.negocio_id = yo.neg),
    jsonb_build_object('papel', null));
$function$;

create function public.red_panel()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_neg text := public.my_negocio_id_text();
  r public.red_certificadores%rowtype;
  b public.red_barberos%rowtype;
begin
  if v_neg is null then raise exception 'sin_perfil' using errcode = '42501'; end if;
  perform public.exige_mi_negocio(v_neg, true);

  select * into r from public.red_certificadores where negocio_id = v_neg and activa;
  if found then
    return jsonb_build_object(
      'papel', 'barberia',
      'red', jsonb_build_object(
        'admite', r.admite, 'cuota_cents', r.cuota_cents, 'cuota_desde_cliente', r.cuota_desde_cliente,
        'prueba_cents', r.prueba_cents, 'enlace_pago', r.enlace_pago, 'normas', r.normas, 'max_barberos', r.max_barberos,
        'propia', exists (select 1 from public.red_barberos x where x.negocio_id = v_neg),
        'propia_falta', to_jsonb(public.red_falta(v_neg)),
        'pagan', (select count(*) from public.red_cuotas q where q.certificador = v_neg and q.hasta is null),
        'pagan_cents', (select coalesce(sum(q.cuota_cents), 0) from public.red_cuotas q where q.certificador = v_neg and q.hasta is null)),
      'barberos', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', rb.negocio_id,
                 'nombre', coalesce(nullif(btrim(np.nombre_publico), ''), nullif(btrim(p.nombre_negocio), ''), p.nombre),
                 'persona', nullif(btrim(concat_ws(' ', p.nombre, p.apellido)), ''),
                 'telefono', coalesce(nullif(btrim(np.telefono), ''), p.phone),
                 'correo', p.email,
                 'slug', case when np.portal_activo then np.slug end,
                 'estado', rb.estado, 'visible', rb.visible, 'pedido_en', rb.pedido_en,
                 'prueba_pedida_en', rb.prueba_pedida_en, 'sello_en', rb.sello_en, 'retirado_en', rb.retirado_en,
                 'motivo', rb.motivo, 'falta', to_jsonb(public.red_falta(rb.negocio_id)),
                 'sale', v.negocio_id is not null,
                 'clientes', q.clientes, 'fallidas', q.fallidas,
                 'cuota', jsonb_build_object('estado', q.estado, 'empieza', q.empieza, 'paga_desde', q.paga_desde, 'corta_el', q.corta_el),
                 'valoracion', (select round(avg(o.puntuacion)::numeric, 1) from public.resenas o where o.negocio_id = rb.negocio_id and o.visible),
                 'resenas', (select count(*) from public.resenas o where o.negocio_id = rb.negocio_id and o.visible)
               ) order by array_position(array['pedido', 'formacion', 'con_sello', 'retirado'], rb.estado),
                          rb.prueba_pedida_en nulls last, rb.pedido_en)
          from public.red_barberos rb
          left join public.profiles p on p.id = public.titular_del_negocio(rb.negocio_id)
          left join public.negocio_portal np on np.negocio_id = rb.negocio_id
          left join public.red_a_la_vista() v on v.negocio_id = rb.negocio_id
         cross join lateral public.red_cuota_estado(rb.negocio_id) q
         where rb.certificador = v_neg and rb.negocio_id <> v_neg), '[]'::jsonb),
      'avisos', coalesce((
        select jsonb_agg(jsonb_build_object('id', a.id, 'cp', a.codigo_postal, 'telefono', a.telefono,
                                            'desde', a.acepta_en, 'avisado', a.avisado_en is not null) order by a.codigo_postal, a.acepta_en)
          from public.red_avisos a where a.negocio_id = v_neg), '[]'::jsonb));
  end if;

  select * into b from public.red_barberos where negocio_id = v_neg;
  if found then
    return jsonb_build_object(
      'papel', 'barbero', 'estado', b.estado, 'visible', b.visible, 'motivo', b.motivo,
      'prueba_pedida_en', b.prueba_pedida_en, 'sello_en', b.sello_en, 'falta', to_jsonb(public.red_falta(v_neg)),
      'sale', exists (select 1 from public.red_a_la_vista() v where v.negocio_id = v_neg),
      'red', (select jsonb_build_object(
                'nombre', coalesce(nullif(btrim(np.nombre_publico), ''), nullif(btrim(p.nombre_negocio), '')),
                'telefono', coalesce(nullif(btrim(np.telefono), ''), p.phone),
                'cuota_cents', c.cuota_cents, 'cuota_desde_cliente', c.cuota_desde_cliente, 'prueba_cents', c.prueba_cents,
                'enlace_pago', c.enlace_pago, 'normas', c.normas)
                from public.red_certificadores c
                left join public.negocio_portal np on np.negocio_id = c.negocio_id
                left join public.profiles p on p.id = public.titular_del_negocio(c.negocio_id)
               where c.negocio_id = b.certificador),
      'cuota', (select jsonb_build_object('estado', q.estado, 'empieza', q.empieza, 'paga_desde', q.paga_desde, 'corta_el', q.corta_el, 'clientes', q.clientes)
                  from public.red_cuota_estado(v_neg) q),
      'reservas', coalesce((
        select jsonb_agg(x.fila order by x.inicio desc)
          from (
            select c.inicio, jsonb_build_object('cita', c.id, 'inicio', c.inicio, 'estado', c.estado, 'cliente', cl.nombre,
                                                'de_la_red', rr.de_la_red, 'cp', rr.codigo_postal) as fila
              from public.red_reservas rr
              join public.citas c on c.id = rr.cita_id
              left join public.clientes cl on cl.id = rr.cliente_id
             where rr.negocio_id = v_neg
             order by c.inicio desc limit 30) x), '[]'::jsonb));
  end if;

  return jsonb_build_object(
    'papel', null, 'falta', to_jsonb(public.red_falta(v_neg)),
    'redes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.negocio_id, 'nombre', coalesce(nullif(btrim(np.nombre_publico), ''), nullif(btrim(p.nombre_negocio), '')),
               'cuota_cents', c.cuota_cents, 'cuota_desde_cliente', c.cuota_desde_cliente,
               'prueba_cents', c.prueba_cents, 'normas', c.normas) order by c.creada_en)
        from public.red_certificadores c
        left join public.negocio_portal np on np.negocio_id = c.negocio_id
        left join public.profiles p on p.id = public.titular_del_negocio(c.negocio_id)
       where c.activa and c.admite), '[]'::jsonb));
end;
$function$;

-- ---------------------------------------------------------------------------
-- 6. Lo que puede hacer cada uno. Siempre sobre SU negocio, y solo quien lo gestiona.
-- Los fallos van como codigo: la frase la pone la pantalla (lib/red/red.ts).
-- ---------------------------------------------------------------------------

create function public.red_barbero(p_accion text, p_red text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_neg text := public.my_negocio_id_text();
  b public.red_barberos%rowtype;
begin
  if v_neg is null then raise exception 'sin_perfil' using errcode = '42501'; end if;
  perform public.exige_mi_negocio(v_neg, true);
  -- La demo la comparte todo el mundo: que un visitante la apuntara llenaria la red de peticiones falsas.
  if v_neg = 'demo_salon_001' then raise exception 'red_demo'; end if;

  select * into b from public.red_barberos where negocio_id = v_neg for update;

  if p_accion = 'pedir' then
    if exists (select 1 from public.red_certificadores where negocio_id = v_neg and activa) then raise exception 'red_es_barberia'; end if;
    if not exists (select 1 from public.red_certificadores where negocio_id = p_red and activa and admite) then raise exception 'red_cerrada'; end if;
    if (select count(*) from public.profesionales where negocio_id = v_neg and activo = true) > 1 then raise exception 'red_una_persona'; end if;
    if b.negocio_id is not null and b.estado <> 'retirado' then raise exception 'red_ya_estas'; end if;
    insert into public.red_barberos (negocio_id, certificador) values (v_neg, p_red)
    on conflict (negocio_id) do update
      set certificador = excluded.certificador, estado = 'pedido', visible = true, pedido_en = now(),
          prueba_pedida_en = null, sello_en = null, retirado_en = null, motivo = null, sin_pagar_desde = null;
    return public.red_panel();
  end if;

  if b.negocio_id is null then raise exception 'red_no_estas'; end if;

  case p_accion
    when 'prueba' then
      if b.estado <> 'formacion' then raise exception 'red_no_toca'; end if;
      update public.red_barberos set prueba_pedida_en = now() where negocio_id = v_neg;
    when 'mostrar' then
      update public.red_barberos set visible = true where negocio_id = v_neg;
    when 'ocultar' then
      update public.red_barberos set visible = false where negocio_id = v_neg;
    when 'salir' then
      delete from public.red_barberos where negocio_id = v_neg;
    else raise exception 'red_accion';
  end case;
  return public.red_panel();
end;
$function$;

create function public.red_barberia(p_accion text, p_barbero text default null, p_motivo text default null, p_comprobado boolean default false)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_neg text := public.my_negocio_id_text();
  v_motivo text := nullif(btrim(regexp_replace(coalesce(p_motivo, ''), '\s+', ' ', 'g')), '');
  r public.red_certificadores%rowtype;
  b public.red_barberos%rowtype;
  v_previo jsonb;
begin
  if v_neg is null then raise exception 'sin_perfil' using errcode = '42501'; end if;
  perform public.exige_mi_negocio(v_neg, true);
  select * into r from public.red_certificadores where negocio_id = v_neg and activa for update;
  if not found then raise exception 'red_no_das_sello' using errcode = '42501'; end if;

  -- La propia barberia puede salir con su equipo: no paga cuota ni se da el sello a si misma.
  if p_accion = 'salir_yo' then
    insert into public.red_barberos (negocio_id, certificador, estado, sello_en) values (v_neg, v_neg, 'con_sello', now())
    on conflict (negocio_id) do nothing;
    return public.red_panel();
  elsif p_accion = 'quitarme' then
    delete from public.red_barberos where negocio_id = v_neg;
    return public.red_panel();
  end if;

  select * into b from public.red_barberos
   where negocio_id = p_barbero and certificador = v_neg and negocio_id <> v_neg for update;
  if not found then raise exception 'red_no_es_tuyo' using errcode = '42501'; end if;

  case p_accion
    when 'aceptar', 'sello' then
      if p_accion = 'aceptar' and b.estado <> 'pedido' then raise exception 'red_no_toca'; end if;
      if p_accion = 'sello' and b.estado = 'con_sello' then raise exception 'red_no_toca'; end if;
      -- Sin haber visto el DNI, el alta de autonomo y el seguro no hay sello: va a entrar en una casa.
      if p_accion = 'sello' and not coalesce(p_comprobado, false) then raise exception 'red_sin_comprobar'; end if;
      if b.estado not in ('formacion', 'con_sello')
         and (select count(*) from public.red_barberos x
               where x.certificador = v_neg and x.negocio_id <> v_neg and x.estado in ('formacion', 'con_sello')) >= r.max_barberos then
        raise exception 'red_sin_sitio';
      end if;
      v_previo := public.red_acceso_incluir(b.negocio_id, true);
      update public.red_barberos
         set estado = case when p_accion = 'sello' then 'con_sello' else 'formacion' end,
             sello_en = case when p_accion = 'sello' then now() else sello_en end,
             retirado_en = null, motivo = null, sin_pagar_desde = null,
             acceso_previo = coalesce(acceso_previo, v_previo)
       where negocio_id = b.negocio_id;
    when 'rechazar' then
      if b.estado <> 'pedido' then raise exception 'red_no_toca'; end if;
      delete from public.red_barberos where negocio_id = b.negocio_id;
    when 'quitar' then
      if b.estado not in ('formacion', 'con_sello') then raise exception 'red_no_toca'; end if;
      if v_motivo is null or char_length(v_motivo) < 5 then raise exception 'red_sin_motivo'; end if;
      update public.red_cuotas set hasta = greatest(desde, current_date) where negocio_id = b.negocio_id and hasta is null;
      if b.acceso_previo is not null then perform public.red_acceso_devolver(b.negocio_id); end if;
      update public.red_barberos
         set estado = 'retirado', retirado_en = now(), motivo = left(v_motivo, 300), sin_pagar_desde = null, acceso_previo = null
       where negocio_id = b.negocio_id;
    when 'paga' then
      if b.estado <> 'con_sello' then raise exception 'red_no_toca'; end if;
      insert into public.red_cuotas (negocio_id, certificador, cuota_cents, mecha_pct)
      values (b.negocio_id, v_neg, r.cuota_cents, r.mecha_pct)
      on conflict (negocio_id) where hasta is null do nothing;
      update public.red_barberos set sin_pagar_desde = null where negocio_id = b.negocio_id;
    when 'no_paga' then
      if b.estado <> 'con_sello' then raise exception 'red_no_toca'; end if;
      update public.red_cuotas set hasta = greatest(desde, current_date) where negocio_id = b.negocio_id and hasta is null;
      update public.red_barberos set sin_pagar_desde = coalesce(sin_pagar_desde, current_date) where negocio_id = b.negocio_id;
    else raise exception 'red_accion';
  end case;

  -- Quien entra en una casa con este sello es cosa seria: queda quien lo dio o lo quito, y cuando.
  if p_accion in ('sello', 'quitar') then
    insert into public.eventos_negocio (negocio_id, tipo, entidad, entidad_id, actor, resumen, motivo)
    values (b.negocio_id, case when p_accion = 'sello' then 'red_sello_dado' else 'red_sello_quitado' end,
            'red_barberos', v_neg, coalesce(auth.uid()::text, 'sistema'),
            case when p_accion = 'sello' then 'Sello de la red a domicilio dado' else 'Sello de la red a domicilio retirado' end,
            left(v_motivo, 300));
  end if;
  return public.red_panel();
end;
$function$;

-- Un cambio de cuota o de reparto parte los periodos abiertos: cada tramo guarda lo que valia.
create function public.red_partir_periodos(p_certificador text)
returns void
language plpgsql
set search_path to 'public'
as $function$
declare
  r public.red_certificadores%rowtype;
  v_ids text[];
begin
  select * into r from public.red_certificadores where negocio_id = p_certificador;
  with cerrados as (
    update public.red_cuotas set hasta = greatest(desde, current_date)
     where certificador = p_certificador and hasta is null
       and (cuota_cents, mecha_pct) is distinct from (r.cuota_cents, r.mecha_pct)
    returning negocio_id
  )
  select array_agg(negocio_id) into v_ids from cerrados;
  insert into public.red_cuotas (negocio_id, certificador, cuota_cents, mecha_pct)
  select x, p_certificador, r.cuota_cents, r.mecha_pct from unnest(coalesce(v_ids, '{}')) x;
end;
$function$;

create function public.red_ajustes(p_cambios jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_neg text := public.my_negocio_id_text();
begin
  if v_neg is null then raise exception 'sin_perfil' using errcode = '42501'; end if;
  perform public.exige_mi_negocio(v_neg, true);
  begin
    update public.red_certificadores set
      admite = coalesce((p_cambios->>'admite')::boolean, admite),
      cuota_cents = coalesce((p_cambios->>'cuota_cents')::int, cuota_cents),
      cuota_desde_cliente = coalesce((p_cambios->>'cuota_desde_cliente')::smallint, cuota_desde_cliente),
      prueba_cents = coalesce((p_cambios->>'prueba_cents')::int, prueba_cents),
      enlace_pago = case when p_cambios ? 'enlace_pago' then nullif(btrim(p_cambios->>'enlace_pago'), '') else enlace_pago end,
      normas = case when p_cambios ? 'normas' then nullif(btrim(p_cambios->>'normas'), '') else normas end
    where negocio_id = v_neg and activa;
  exception when check_violation or invalid_text_representation or numeric_value_out_of_range then
    raise exception 'red_dato';
  end;
  if not found then raise exception 'red_no_das_sello' using errcode = '42501'; end if;
  perform public.red_partir_periodos(v_neg);
  return public.red_panel();
end;
$function$;

create function public.red_aviso(p_id uuid, p_accion text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_neg text := public.my_negocio_id_text();
begin
  if v_neg is null then raise exception 'sin_perfil' using errcode = '42501'; end if;
  perform public.exige_mi_negocio(v_neg, true);
  if p_accion = 'avisado' then
    update public.red_avisos set avisado_en = now() where id = p_id and negocio_id = v_neg;
  elsif p_accion = 'borrar' then
    delete from public.red_avisos where id = p_id and negocio_id = v_neg;
  else
    raise exception 'red_accion';
  end if;
  return public.red_panel();
end;
$function$;

-- Sin negocio, la lista. Con el, enciende o apaga que de el sello, y fija su parte y su tope.
create function public.staff_red(p_negocio_id text default null, p_activa boolean default null,
                                 p_mecha_pct integer default null, p_max_barberos integer default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  r public.red_certificadores%rowtype;
  v_previo jsonb;
begin
  if not public.is_staff() then raise exception 'not_authorized' using errcode = '42501'; end if;

  if p_negocio_id is not null then
    if p_negocio_id = 'demo_salon_001' or public.titular_del_negocio(p_negocio_id) is null then raise exception 'sin_negocio'; end if;
    select * into r from public.red_certificadores where negocio_id = p_negocio_id for update;
    if coalesce(p_activa, r.activa, false) then
      -- Un barbero de otra red no puede dar el sello a la vez: saldria juzgado por otro.
      if exists (select 1 from public.red_barberos where negocio_id = p_negocio_id and certificador <> p_negocio_id) then
        raise exception 'red_ya_estas';
      end if;
      -- Mientras lleve la red no se le puede acabar la prueba: se quedarian todos sin quien los atienda.
      v_previo := public.red_acceso_incluir(p_negocio_id, false);
      insert into public.red_certificadores (negocio_id, mecha_pct, max_barberos, acceso_previo)
      values (p_negocio_id, coalesce(p_mecha_pct, 0), coalesce(p_max_barberos, 30), v_previo)
      on conflict (negocio_id) do update
        set activa = true, mecha_pct = coalesce(p_mecha_pct, red_certificadores.mecha_pct),
            max_barberos = coalesce(p_max_barberos, red_certificadores.max_barberos),
            acceso_previo = coalesce(red_certificadores.acceso_previo, excluded.acceso_previo);
      perform public.red_partir_periodos(p_negocio_id);
    elsif r.activa then
      update public.red_certificadores set activa = false, acceso_previo = null where negocio_id = p_negocio_id;
      if r.acceso_previo is not null then perform public.red_acceso_devolver(p_negocio_id); end if;
    end if;
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'negocio_id', c.negocio_id, 'activa', c.activa, 'mecha_pct', c.mecha_pct, 'max_barberos', c.max_barberos,
             'barberos', (select count(*) from public.red_barberos b where b.certificador = c.negocio_id and b.estado in ('formacion', 'con_sello')),
             'pagan', (select count(*) from public.red_cuotas q where q.certificador = c.negocio_id and q.hasta is null)) order by c.creada_en)
      from public.red_certificadores c), '[]'::jsonb);
end;
$function$;

-- ---------------------------------------------------------------------------
-- 7. Permisos
-- ---------------------------------------------------------------------------

revoke all on function public.red_acceso_incluir(text, boolean) from public, anon, authenticated;
revoke all on function public.red_acceso_devolver(text) from public, anon, authenticated;
revoke all on function public.red_barbero_se_va() from public, anon, authenticated;
revoke all on function public.red_falta(text) from public, anon, authenticated;
revoke all on function public.red_cuota_estado(text) from public, anon, authenticated;
revoke all on function public.red_a_la_vista() from public, anon, authenticated;
revoke all on function public.red_partir_periodos(text) from public, anon, authenticated;
grant execute on function public.red_acceso_incluir(text, boolean) to service_role;
grant execute on function public.red_acceso_devolver(text) to service_role;
grant execute on function public.red_falta(text) to service_role;
grant execute on function public.red_cuota_estado(text) to service_role;
grant execute on function public.red_a_la_vista() to service_role;
grant execute on function public.red_partir_periodos(text) to service_role;

-- A anon, porque quien busca barbero, deja su telefono o reserva no tiene cuenta. Ninguna acepta un
-- negocio: el de la reserva sale del slug, y las dos primeras no dejan elegirlo.
revoke all on function public.red_buscar(text) from public;
revoke all on function public.red_avisame(text, text, boolean) from public;
revoke all on function public.crear_cita_publica_red(text, uuid[], uuid, timestamptz, text, text, text, text, text, text, boolean, text) from public;
grant execute on function public.red_buscar(text) to anon, authenticated, service_role;
grant execute on function public.red_avisame(text, text, boolean) to anon, authenticated, service_role;
grant execute on function public.crear_cita_publica_red(text, uuid[], uuid, timestamptz, text, text, text, text, text, text, boolean, text) to anon, authenticated, service_role;

revoke all on function public.red_resumen() from public, anon;
revoke all on function public.red_panel() from public, anon;
revoke all on function public.red_barbero(text, text) from public, anon;
revoke all on function public.red_barberia(text, text, text, boolean) from public, anon;
revoke all on function public.red_ajustes(jsonb) from public, anon;
revoke all on function public.red_aviso(uuid, text) from public, anon;
revoke all on function public.staff_red(text, boolean, integer, integer) from public, anon;
grant execute on function public.red_resumen() to authenticated, service_role;
grant execute on function public.red_panel() to authenticated, service_role;
grant execute on function public.red_barbero(text, text) to authenticated, service_role;
grant execute on function public.red_barberia(text, text, text, boolean) to authenticated, service_role;
grant execute on function public.red_ajustes(jsonb) to authenticated, service_role;
grant execute on function public.red_aviso(uuid, text) to authenticated, service_role;
grant execute on function public.staff_red(text, boolean, integer, integer) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 8. Lo que ya habia y tiene que conocer las tablas nuevas. Los tres cuerpos son los DESPLEGADOS
-- (pg_get_functiondef de produccion): solo cambian las lineas de la red.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.baja_salon_clasificacion()
 RETURNS TABLE(tabla text, tratamiento text, exportar boolean)
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  values
    ('agenda_ojos_latido', 'borrar', false),
    ('audit_log', 'borrar', false),
    ('auditoria_registros', 'borrar', false),
    ('bloqueos_profesional', 'borrar', false),
    ('campana_destinatarios', 'borrar', true),
    ('campanas', 'borrar', true),
    ('chispa_acciones', 'borrar', false),
    ('chispa_auditoria', 'borrar', false),
    ('chispa_memoria', 'borrar', false),
    ('cliente_contactos', 'borrar', true),
    ('cita_pago_enlaces', 'borrar', false),
    ('citas_propuestas_cambio', 'borrar', false),
    ('cliente_fotos', 'borrar', true),
    ('cola_dia', 'borrar', false),
    ('consentimientos_cliente', 'borrar', true),
    ('contratos', 'borrar', false),
    ('conversaciones', 'borrar', true),
    ('conversaciones_ia', 'borrar', true),
    ('cumpleanos_avisos', 'borrar', false),
    ('errores_cliente', 'borrar', false),
    ('eventos_negocio', 'borrar', false),
    ('fichas_tecnicas_color', 'borrar', true),
    ('fuga_clientas_avisos', 'borrar', false),
    ('grupos_familiares', 'borrar', true),
    ('hallazgos_ia', 'borrar', false),
    ('hallazgos_notificaciones', 'borrar', false),
    ('informes_periodicos_enviados', 'borrar', false),
    ('lista_espera', 'borrar', true),
    ('lista_espera_avisos', 'borrar', false),
    ('lista_espera_ofertas', 'borrar', false),
    ('logros_desbloqueados', 'borrar', true),
    ('movimientos_inventario', 'borrar', false),
    ('n8n_webhook_config', 'borrar', false),
    ('negocio_config', 'borrar', false),
    ('negocio_fotos', 'borrar', false),
    ('notas_internas_cliente', 'borrar', true),
    ('objetivos_profesional', 'borrar', false),
    ('planes_ia', 'borrar', false),
    ('presupuestos', 'borrar', true),
    ('pruebas_alergia', 'borrar', true),
    ('recompensas_canjeadas', 'borrar', true),
    ('red_avisos', 'borrar', false),
    ('red_barberos', 'borrar', false),
    ('red_certificadores', 'borrar', false),
    ('resenas', 'borrar', true),
    ('reservas_grupo', 'borrar', true),
    ('salon_acceso', 'borrar', false),
    ('soporte_mensajes', 'borrar', false),
    ('turnos_intercambio', 'borrar', false),
    ('whatsapp_eventos', 'borrar', false),

    ('citas', 'limpiar', true),
    ('clientes', 'limpiar', true),
    ('negocio_pasarela', 'limpiar', false),
    ('negocio_portal', 'limpiar', false),
    ('profesionales', 'limpiar', true),

    ('cobros', 'legal', true),
    ('config_fiscal', 'legal', true),
    ('facturas', 'legal', true),
    ('fichajes', 'legal', true),
    ('gastos', 'legal', true),
    ('jornada_correcciones', 'legal', true),
    ('pagos', 'legal', true),
    ('sesiones_caja', 'legal', true),
    ('caja_movimientos', 'legal', true),
    ('tarjetas_regalo', 'legal', true),
    ('tickets_verifactu', 'legal', true),

    ('bajas_salon', 'sin_datos', false),
    ('bonos', 'sin_datos', true),
    ('categorias_servicio', 'sin_datos', true),
    ('cierres_negocio', 'sin_datos', false),
    ('cita_consumos', 'sin_datos', false),
    ('cita_fases', 'sin_datos', false),
    ('cita_productos', 'sin_datos', true),
    ('citas_historial', 'sin_datos', false),
    ('comisiones', 'sin_datos', true),
    ('comisiones_por_categoria', 'sin_datos', false),
    ('comisiones_tramos', 'sin_datos', false),
    ('inventario', 'sin_datos', true),
    ('logros', 'sin_datos', false),
    ('negocio_clasificacion', 'sin_datos', false),
    ('negocio_horarios', 'sin_datos', false),
    ('negocio_limites', 'sin_datos', false),
    ('niveles_fidelizacion', 'sin_datos', false),
    ('presupuesto_conceptos', 'sin_datos', false),
    ('productos', 'sin_datos', true),
    ('profesional_categorias_historial', 'sin_datos', false),
    ('recompensas', 'sin_datos', false),
    ('recursos', 'sin_datos', false),
    ('red_cuotas', 'sin_datos', false),
    ('red_reservas', 'sin_datos', false),
    ('service_addons', 'sin_datos', true),
    ('service_category_pricing', 'sin_datos', false),
    ('service_variants', 'sin_datos', true),
    ('servicios', 'sin_datos', true),
    ('servicios_combinables', 'sin_datos', false),
    ('servicios_sugeridos', 'sin_datos', false),

    ('profiles', 'cuentas', false)
$function$;

CREATE OR REPLACE FUNCTION public.retencion_tecnica()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_cron bigint;
  v_hallazgos bigint;
  v_whatsapp bigint;
  v_avisos bigint;
begin
  delete from cron.job_run_details where end_time < now() - interval '7 days';
  get diagnostics v_cron = row_count;

  -- De cada clave se conserva la ultima aparicion: el panel sabe desde cuando existe un
  -- hallazgo por el primero que ve, y lo revisado por staff no se toca.
  delete from public.vigilancia_hallazgos h
   where h.creado_en < now() - interval '30 days'
     and h.notas_staff is null
     and h.revisado_en is null
     and exists (
       select 1 from public.vigilancia_hallazgos m
        where m.clave = h.clave and m.creado_en > h.creado_en
     );
  get diagnostics v_hallazgos = row_count;

  -- 12 meses: lo mismo que conversaciones_ia. Es lo que el salon ve en su historial.
  delete from public.whatsapp_eventos where created_at < now() - interval '12 months';
  get diagnostics v_whatsapp = row_count;

  -- Quien dejo su telefono para saber cuando llega un barbero a su zona: seis meses, como se le dice.
  delete from public.red_avisos where acepta_en < now() - interval '6 months';
  get diagnostics v_avisos = row_count;

  return jsonb_build_object('cron', v_cron, 'hallazgos', v_hallazgos, 'whatsapp', v_whatsapp, 'avisos_red', v_avisos);
end;
$function$;

CREATE OR REPLACE FUNCTION public.vigilancia_bd_superficie_anon()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  hallazgos jsonb := '[]'::jsonb;
  rec record;
  v_publicas text[] := array[
    'portal_info', 'portal_dias_disponibles', 'portal_dias_disponibles_cadena',
    'disponibilidad_publica', 'disponibilidad_publica_cadena', 'sugerencias_portal',
    'crear_cita_publica', 'crear_cita_publica_cadena', 'crear_cita_publica_grupo',
    -- A domicilio (20261219120000): sacan el negocio del slug y el trayecto lo pone el salon.
    'portal_dias_domicilio', 'disponibilidad_publica_domicilio', 'crear_cita_publica_domicilio',
    -- Red a domicilio (20261222160000): buscar por codigo postal, dejar un aviso y reservar.
    'red_buscar', 'red_avisame', 'crear_cita_publica_red',
    'lista_espera_unirse_publica', 'resenas_publicas', 'resenas_por_profesional',
    'crear_resena_publica',
    'cita_publica', 'cancelar_cita_publica', 'modificar_cita_publica',
    'confirmar_cita_oferta', 'responder_propuesta_cambio', 'actualizar_consentimiento_ia',
    'pago_info_publica', 'completar_datos_pago_publico', 'presupuesto_publico',
    'aceptar_presupuesto_publico', 'presupuesto_enviar_mensaje_publico',
    'negocio_contacto_publico', 'enviar_mensaje_contacto_publico', 'crear_solicitud_publica',
    'horas_llamada_ocupadas', 'buscar_salones_publico', 'ciudades_directorio_publico',
    'ciudades_externas_publico', 'salon_directorio_publico', 'salones_externos_publico',
    'registrar_error_cliente',
    'is_shared_demo_visitor', 'is_staff', 'is_team_member', 'my_app_role', 'my_negocio_id',
    'my_negocio_id_text', 'acceso_salon_estado', 'jornada_config', 'demo_visits_status'
  ];
begin
  for rec in
    select p.proname, pg_get_function_identity_arguments(p.oid) as args,
           (p.proname = any (v_publicas)) as en_lista,
           (pg_get_functiondef(p.oid) ~* 'exige_mi_negocio') as usa_guard
      from pg_proc p
      join pg_namespace ns on ns.oid = p.pronamespace
     where ns.nspname = 'public'
       and p.prokind = 'f'
       and p.prosecdef
       and p.prorettype <> 'trigger'::regtype
       and p.proname <> 'exige_mi_negocio'
       and has_function_privilege('anon', p.oid, 'execute')
  loop
    if not rec.en_lista then
      hallazgos := hallazgos || jsonb_build_object(
        'tipo', 'fuera-de-lista', 'nivel', 'bloqueante', 'ambito', 'seguridad',
        'funcion', rec.proname,
        'titulo', format('public.%s es SECURITY DEFINER y la puede ejecutar cualquiera sin cuenta', rec.proname),
        'detalle', format(
          'public.%s(%s) esta concedida a anon y no esta en la lista blanca de ' ||
          'vigilancia_bd_superficie_anon(). Con la clave publishable, que va en la web, se ' ||
          'llama por REST sin sesion. Si es del portal publico, anadela a la lista en una ' ||
          'migracion; si no: revoke execute on function public.%s(%s) from public, anon.',
          rec.proname, rec.args, rec.proname, rec.args));
    end if;
    if rec.usa_guard then
      hallazgos := hallazgos || jsonb_build_object(
        'tipo', 'guard-abierto', 'nivel', 'bloqueante', 'ambito', 'seguridad',
        'funcion', rec.proname,
        'titulo', format('public.%s se fia de exige_mi_negocio y esta abierta a anon', rec.proname),
        'detalle', format(
          'exige_mi_negocio deja pasar el uid nulo a proposito: sin sesion no comprueba nada. ' ||
          'Una funcion que se apoye en ese guard NO puede estar concedida a anon, porque ' ||
          'cualquiera operaria sobre el salon que quisiera. public.%s(%s).', rec.proname, rec.args));
    end if;
  end loop;

  for rec in
    select pol.tablename, pol.policyname, pol.cmd, pol.roles::text as roles
      from pg_policies pol
     where pol.schemaname = 'public'
       and pol.permissive = 'PERMISSIVE'
       and (btrim(coalesce(pol.qual, '')) = 'true' or btrim(coalesce(pol.with_check, '')) = 'true')
       and pol.roles && array['anon', 'authenticated', 'public']::name[]
  loop
    hallazgos := hallazgos || jsonb_build_object(
      'tipo', 'politica-abierta', 'nivel', 'bloqueante', 'ambito', 'seguridad',
      'funcion', rec.tablename || '-' || rec.policyname,
      'titulo', format('La tabla %s tiene una politica abierta a todos (%s)', rec.tablename, rec.policyname),
      'detalle', format(
        'La politica %s (%s, roles %s) es USING/WITH CHECK (true): cualquier usuario registrado, ' ||
        'y el alta es libre, lee o escribe esa tabla entera. Atala al llamante o quitala.',
        rec.policyname, rec.cmd, rec.roles));
  end loop;

  return hallazgos;
end;
$function$;

-- Las dos publicas que no reciben un negocio: buscar (un codigo postal; devuelve lo que ya es publico de
-- quien tiene sello) y dejar el movil para que avisen. Van en la lista de publicas a proposito de
-- vigilancia_bd(). Parche por ancla, como en 20260829092623: si la lista se mueve, esto falla y se ve.
do $parche$
declare
  v_def text := pg_get_functiondef('public.vigilancia_bd()'::regprocedure);
  v_ancla text := '''confirmar_cita_cliente'', ''confirmar_cita_oferta'', ''vigilancia_bd''';
begin
  if position('''red_buscar''' in v_def) > 0 then return; end if;
  if position(v_ancla in v_def) = 0 then
    raise exception 'no se encuentra la lista de publicas de vigilancia_bd()';
  end if;
  execute replace(v_def, v_ancla, v_ancla || ', ''red_buscar'', ''red_avisame''');
end;
$parche$;
