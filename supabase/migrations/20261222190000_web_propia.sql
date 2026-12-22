-- La web de cada negocio: su portada, sus enlaces y su aspecto (22 dic 2026)
--
-- Que es. Un negocio puede tener su propia web dentro de Mecha: una portada con lo suyo (fotos, servicios,
-- equipo, horario) y todas sus paginas publicas en su direccion, <slug>.mechaa.es. Sin esto, sus paginas
-- siguen donde estaban, en www.mechaa.es/app/...
--
-- Quien decide que. La fila de negocio_web la crea el staff (staff_web), porque una direccion necesita DNS y
-- certificado. Lo que se ve en ella (fotos, textos, servicios, horario) es lo que el negocio ya escribe en sus
-- Ajustes: no hay nada nuevo que rellenar, salvo sus redes.
--
-- Reglas que conviene no romper:
--   * marca_negocio() es la unica que dice como se llama, de que color es, en que direccion esta y que paginas
--     tiene un negocio. Reserva, portada, club, tienda y domicilio la leen de ahi: si cada una lo compusiera,
--     acabarian diciendo cosas distintas.
--   * webs_propias() solo ensena negocios con web propia: es lo que lee el build para dejar hechas sus
--     paginas. No lista clientes.
--   * Con direccion propia, el enlace (slug) no se cambia: la direccion es ese enlace.

create table public.negocio_web (
  negocio_id text primary key,
  dominio text unique check (dominio is null or dominio ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'),
  activa boolean not null default true,
  tema text not null default 'claro' check (tema in ('claro', 'oscuro')),
  icono_url text check (icono_url is null or (icono_url ~ '^https://' and char_length(icono_url) <= 400)),
  compartir_url text check (compartir_url is null or (compartir_url ~ '^https://' and char_length(compartir_url) <= 400)),
  buscadores boolean not null default false,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
comment on table public.negocio_web is 'Negocios con web propia. La escribe el staff con staff_web().';
comment on column public.negocio_web.dominio is 'Sin https. Tiene que existir ya en Vercel y en el DNS.';
comment on column public.negocio_web.buscadores is
  'Google puede ensenarla. Nace apagado: mientras se prepara, quien la encontrase reservaria en una agenda que aun no se usa.';
comment on column public.negocio_web.icono_url is 'Cuadrado: el icono de la pestana y de la pantalla de inicio del movil.';
comment on column public.negocio_web.compartir_url is 'La imagen que sale al mandar el enlace, 1200 x 630.';

alter table public.negocio_web enable row level security;
revoke all on table public.negocio_web from public, anon, authenticated;
grant all on table public.negocio_web to service_role;
create trigger trg_gate_suscripcion_exige_acceso before insert or update or delete on public.negocio_web
  for each statement execute function public.exige_negocio_con_acceso();

-- Las redes del negocio, que escribe el en Ajustes. Solo enlaces enteros a las que conocemos.
create function public.redes_validas(p jsonb)
returns boolean
language sql
immutable
set search_path to 'public'
as $function$
  select case when jsonb_typeof(p) <> 'object' then false else not exists (
    select 1 from jsonb_each(p) e
     where e.key not in ('instagram', 'tiktok', 'youtube', 'twitch', 'facebook')
        or jsonb_typeof(e.value) <> 'string'
        or (e.value #>> '{}') !~ '^https://[^\s<>"]{3,200}$') end;
$function$;
alter table public.negocio_portal add column redes jsonb not null default '{}'::jsonb check (public.redes_validas(redes));

create function public.negocio_portal_slug_fijo()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  if new.slug is distinct from old.slug and exists (
       select 1 from public.negocio_web w where w.negocio_id = old.negocio_id and w.dominio is not null) then
    raise exception 'slug_con_web_propia' using hint = 'Su direccion usa este enlace. Quitale antes la direccion en el panel de staff.';
  end if;
  return new;
end;
$function$;
-- security definer: quien guarda es el negocio, y no puede leer negocio_web.
alter function public.negocio_portal_slug_fijo() security definer;
create trigger negocio_portal_slug_fijo before update of slug on public.negocio_portal
  for each row execute function public.negocio_portal_slug_fijo();

-- Quien sale en la red, como hasta ahora; y tambien de una sola barberia y sin mirar a mas gente de la que haga falta.
-- La web de quien da el sello lo pregunta en cada visita, y comprobar a cada uno cuesta un par de milisegundos.
drop function public.red_a_la_vista();
create function public.red_a_la_vista(p_certificador text default null, p_tope integer default null)
returns table(negocio_id text, certificador text)
language sql
stable
set search_path to 'public'
as $function$
  select b.negocio_id, b.certificador
    from public.red_barberos b
    join public.red_certificadores r on r.negocio_id = b.certificador and r.activa
   where b.estado = 'con_sello' and b.visible
     and (p_certificador is null or b.certificador = p_certificador)
     and (b.sin_pagar_desde is null or b.sin_pagar_desde + 15 > current_date)
     and public.negocio_con_acceso(b.negocio_id)
     and cardinality(public.red_falta(b.negocio_id)) = 0
   limit p_tope;
$function$;
revoke all on function public.red_a_la_vista(text, integer) from public, anon, authenticated;
grant execute on function public.red_a_la_vista(text, integer) to service_role;

-- Que paginas tiene abiertas un negocio. La tienda dice su nombre, que es como sale en el menu.
create function public.paginas_negocio(p_negocio_id text)
returns jsonb
language sql
stable
set search_path to 'public'
as $function$
  select jsonb_build_object(
    'inicio', exists (select 1 from public.negocio_web w where w.negocio_id = p_negocio_id and w.activa),
    'reservar', exists (select 1 from public.servicios s
                         where s.negocio_id = p_negocio_id and s.activo and s.reservable_online and not coalesce(s.es_puntual, false)),
    'domicilio', case when exists (select 1 from public.red_certificadores r where r.negocio_id = p_negocio_id and r.activa)
                   then exists (select 1 from public.red_a_la_vista(p_negocio_id, 1)) else false end,
    'club', false,
    'tienda', null);
$function$;

create function public.marca_negocio(p_negocio_id text)
returns jsonb
language sql
stable
set search_path to 'public'
as $function$
  select jsonb_build_object(
           'slug', np.slug, 'nombre', np.nombre_publico, 'logo', np.logo_url, 'color', np.color_acento,
           'tipo', (select nc.config->>'tipoSalon' from public.negocio_config nc where nc.negocio_id = np.negocio_id),
           'direccion', np.direccion, 'telefono', np.telefono, 'idioma', np.idioma,
           'tema', coalesce(w.tema, 'claro'), 'dominio', w.dominio, 'icono', w.icono_url,
           'paginas', public.paginas_negocio(np.negocio_id))
    from public.negocio_portal np
    left join public.negocio_web w on w.negocio_id = np.negocio_id and w.activa
   where np.negocio_id = p_negocio_id;
$function$;

-- La portada. Solo quien tiene web propia y la cuenta en regla.
create function public.web_negocio(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $function$
  select public.marca_negocio(np.negocio_id) || jsonb_build_object(
    'descripcion', np.descripcion, 'ciudad', np.ciudad, 'provincia', np.provincia, 'codigo_postal', np.codigo_postal,
    'lat', np.lat, 'lng', np.lng, 'web', np.web, 'redes', np.redes, 'fondo', np.fondo_portal_url,
    'compartir', w.compartir_url, 'buscadores', w.buscadores, 'zona', public.zona_negocio(np.negocio_id),
    'fotos', coalesce((select jsonb_agg(jsonb_build_object('url', f.url, 'alt', f.alt) order by f.orden, f.created_at)
                         from (select * from public.negocio_fotos nf where nf.negocio_id = np.negocio_id
                                order by nf.orden, nf.created_at limit 12) f), '[]'::jsonb),
    'servicios', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', s.id, 'nombre', s.nombre, 'descripcion', s.descripcion,
               -- «Al elegirlo» es dentro de la reserva: aqui, a la vista de todos, solo si salen en el catalogo.
               'precio', case when np.mostrar_precios = 'catalogo' then s.precio end,
               'duracion', s.duracion_activa_min + coalesce(s.duracion_espera_min, 0) + coalesce(s.duracion_activa_extra_min, 0),
               'categoria', coalesce(cs.nombre, s.categoria), 'foto', s.foto_url, 'reservable', s.reservable_online)
             order by cs.orden nulls last, s.precio desc nulls last, s.nombre)
        from public.servicios s left join public.categorias_servicio cs on cs.id = s.categoria_id
       where s.negocio_id = np.negocio_id and s.activo and not coalesce(s.es_puntual, false)), '[]'::jsonb),
    'equipo', coalesce((
      select jsonb_agg(jsonb_build_object('id', pr.id, 'nombre', pr.nombre, 'foto', pr.foto_perfil) order by pr.created_at)
        from public.profesionales pr where pr.negocio_id = np.negocio_id and pr.activo), '[]'::jsonb),
    'horario', coalesce((
      select jsonb_agg(jsonb_build_object('dia', h.dia_semana, 'abierto', h.abierto, 'apertura', h.apertura, 'cierre', h.cierre,
                                          'pausa_inicio', h.pausa_inicio, 'pausa_fin', h.pausa_fin) order by h.dia_semana)
        from public.negocio_horarios h where h.negocio_id = np.negocio_id), '[]'::jsonb),
    -- Los que empiezan de aqui a un mes, enteros: unas vacaciones se dicen hasta el dia que acaban. Saltando los dias
    -- que ya cierra cada semana, que no hace falta apuntar.
    'cierres', coalesce((
      with recursive c as (
        select ci.fecha from public.cierres_negocio ci
         where ci.negocio_id = np.negocio_id and ci.fecha between current_date - 1 and current_date + 30
        union
        select s.fecha from c join public.cierres_negocio s
          on s.negocio_id = np.negocio_id and s.fecha > c.fecha and s.fecha <= c.fecha + 7)
      select jsonb_agg(c.fecha order by c.fecha) from c), '[]'::jsonb),
    'valoracion', (select round(avg(r.puntuacion)::numeric, 1) from public.resenas r where r.negocio_id = np.negocio_id and r.visible),
    'resenas_total', (select count(*) from public.resenas r where r.negocio_id = np.negocio_id and r.visible),
    'resenas', coalesce((
      select jsonb_agg(x.j) from (
        select jsonb_build_object('puntuacion', r.puntuacion, 'comentario', r.comentario, 'autor', r.autor_nombre, 'fecha', r.created_at) as j
          from public.resenas r
         where r.negocio_id = np.negocio_id and r.visible and char_length(btrim(coalesce(r.comentario, ''))) > 0
         order by r.puntuacion desc, r.created_at desc limit 4) x), '[]'::jsonb))
    from public.negocio_portal np
    join public.negocio_web w on w.negocio_id = np.negocio_id and w.activa
   where np.slug = lower(btrim(p_slug)) and np.portal_activo and public.negocio_con_acceso(np.negocio_id);
$function$;

-- Para el build: deja hecho el HTML de cada web propia, con su titulo, su imagen y su contenido.
create function public.webs_propias()
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $function$
  select coalesce(jsonb_agg(public.web_negocio(np.slug) order by np.slug), '[]'::jsonb)
    from public.negocio_web w
    join public.negocio_portal np on np.negocio_id = w.negocio_id
   where w.activa and np.portal_activo and public.negocio_con_acceso(w.negocio_id);
$function$;

-- Para el programa: con esto compone los enlaces y carteles del negocio.
create function public.mi_marca()
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $function$
  select public.marca_negocio(public.my_negocio_id_text());
$function$;

create function public.staff_web(p_negocio_id text default null, p_cambios jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v public.negocio_web%rowtype;
begin
  if not public.is_staff() then raise exception 'solo_staff' using errcode = '42501'; end if;
  if p_negocio_id is not null and p_cambios is not null then
    if not exists (select 1 from public.negocio_portal np where np.negocio_id = p_negocio_id and coalesce(np.slug, '') <> '') then
      return jsonb_build_object('error', 'sin_portal');
    end if;
    select * into v from public.negocio_web where negocio_id = p_negocio_id;
    if not found then
      v.negocio_id := p_negocio_id; v.activa := true; v.tema := 'claro'; v.buscadores := false; v.creado_en := now();
    end if;
    v := jsonb_populate_record(v, (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(p_cambios) e
           where e.key in ('dominio', 'activa', 'tema', 'icono_url', 'compartir_url', 'buscadores')));
    v.dominio := nullif(lower(btrim(coalesce(v.dominio, ''))), '');
    v.actualizado_en := now();
    insert into public.negocio_web select v.*
    on conflict (negocio_id) do update set dominio = excluded.dominio, activa = excluded.activa, tema = excluded.tema,
      icono_url = excluded.icono_url, compartir_url = excluded.compartir_url, buscadores = excluded.buscadores, actualizado_en = now();
  end if;
  return coalesce((select jsonb_agg(to_jsonb(w) || jsonb_build_object('slug', np.slug, 'nombre', np.nombre_publico) order by w.creado_en)
                     from public.negocio_web w left join public.negocio_portal np on np.negocio_id = w.negocio_id), '[]'::jsonb);
end;
$function$;

revoke all on function public.redes_validas(jsonb) from public, anon;
grant execute on function public.redes_validas(jsonb) to authenticated, service_role;
revoke all on function public.negocio_portal_slug_fijo() from public, anon, authenticated;
revoke all on function public.paginas_negocio(text) from public, anon, authenticated;
revoke all on function public.marca_negocio(text) from public, anon, authenticated;
revoke all on function public.web_negocio(text) from public, anon, authenticated;
revoke all on function public.webs_propias() from public, anon, authenticated;
revoke all on function public.mi_marca() from public, anon, authenticated;
revoke all on function public.staff_web(text, jsonb) from public, anon, authenticated;
grant execute on function public.paginas_negocio(text) to service_role;
grant execute on function public.marca_negocio(text) to service_role;
-- Publicas: la portada de quien ha pedido tener web, y la lista de esas portadas para el build.
grant execute on function public.web_negocio(text) to anon, authenticated, service_role;
grant execute on function public.webs_propias() to anon, authenticated, service_role;
grant execute on function public.mi_marca() to authenticated, service_role;
grant execute on function public.staff_web(text, jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- La red a domicilio, vista desde la web de quien da el sello: solo su gente
-- ---------------------------------------------------------------------------

drop function public.red_buscar(text);
create function public.red_buscar(p_cp text default null, p_slug text default null)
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
  v_red text;
  b record;
begin
  -- Cada busqueda calcula huecos de verdad: sin tope, un bucle la convierte en carga.
  if not public.rate_limit_ok('red_buscar', public.request_ip(), 40, interval '1 minute') then
    return jsonb_build_object('error', 'limite');
  end if;

  if p_slug is not null then
    select r.negocio_id into v_red
      from public.negocio_portal np join public.red_certificadores r on r.negocio_id = np.negocio_id and r.activa
     where np.slug = lower(btrim(p_slug)) and np.portal_activo;
    if v_red is null then
      return jsonb_build_object('redes', '[]'::jsonb, 'codigos', '[]'::jsonb, 'cp', v_cp, 'barberos', '[]'::jsonb);
    end if;
  end if;

  if v_cp = '' then
    return case when v_red is null then '{}'::jsonb else jsonb_build_object('marca', public.marca_negocio(v_red)) end || jsonb_build_object(
      'redes', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'nombre', coalesce(nullif(btrim(np.nombre_publico), ''), nullif(btrim(p.nombre_negocio), '')),
                 'logo', np.logo_url, 'admite', r.admite, 'cuota_cents', r.cuota_cents,
                 'cuota_desde_cliente', r.cuota_desde_cliente, 'prueba_cents', r.prueba_cents, 'normas', r.normas
               ) order by r.creada_en)
          from public.red_certificadores r
          left join public.negocio_portal np on np.negocio_id = r.negocio_id
          left join public.profiles p on p.id = public.titular_del_negocio(r.negocio_id)
         -- En la pagina de todos solo salen las que admiten gente o ya tienen quien vaya.
         where r.activa and (r.negocio_id = v_red or (v_red is null and (
                 r.admite or exists (select 1 from public.red_a_la_vista(r.negocio_id, 1)))))), '[]'::jsonb),
      'codigos', coalesce((
        select jsonb_agg(distinct cp.codigo)
          from public.red_a_la_vista(v_red) v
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
    select v.negocio_id, np.slug, np.descripcion, np.logo_url,
           coalesce(nullif(btrim(np.nombre_publico), ''), nullif(btrim(pm.nombre_negocio), ''), pm.nombre) as nombre_publico,
           coalesce(nullif(btrim(nr.nombre_publico), ''), nullif(btrim(pr.nombre_negocio), '')) as sello,
           v.negocio_id = v.certificador as propia,
           vj.tarifa, vj.ida, vj.vuelta
      from public.red_a_la_vista(v_red) v
      join public.negocio_portal np on np.negocio_id = v.negocio_id
      left join public.negocio_portal nr on nr.negocio_id = v.certificador
      left join public.profiles pr on pr.id = public.titular_del_negocio(v.certificador)
      left join public.profiles pm on pm.id = public.titular_del_negocio(v.negocio_id)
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
         where sv.negocio_id = b.negocio_id and sv.activo = true and sv.reservable_online = true and not coalesce(sv.es_puntual, false)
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
revoke all on function public.red_buscar(text, text) from public;
-- Publica, como antes: quien va a un codigo postal. Solo ensena a quien tiene el sello y se ha apuntado.
grant execute on function public.red_buscar(text, text) to anon, authenticated, service_role;

drop function public.red_avisame(text, text, boolean);
create function public.red_avisame(p_cp text, p_telefono text, p_acepta boolean default false, p_slug text default null)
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

  -- El aviso es para la barberia de la pagina donde se ha dejado: el permiso que se da lleva su nombre.
  select r.negocio_id into v_red
    from public.red_certificadores r left join public.negocio_portal np on np.negocio_id = r.negocio_id
   where r.activa and (p_slug is null or np.slug = lower(btrim(p_slug)))
   order by r.creada_en limit 1;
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
revoke all on function public.red_avisame(text, text, boolean, text) from public;
-- Publica, como antes: deja un movil con permiso. Tiene tope por IP y por telefono.
grant execute on function public.red_avisame(text, text, boolean, text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Lo que ya existia y ahora tiene que saber de la web
-- ---------------------------------------------------------------------------

create or replace function pg_temp.parchear(p_firma regprocedure, p_busca text, p_pone text)
returns void
language plpgsql
as $$
declare
  v_def text := pg_get_functiondef(p_firma);
  v_nuevo text := replace(v_def, p_busca, p_pone);
begin
  if v_nuevo = v_def then
    raise exception 'parchear: no aparece el texto en %: %', p_firma, left(p_busca, 80);
  end if;
  execute v_nuevo;
end;
$$;

-- La pagina de reservas se viste como las demas y sabe volver a la portada.
select pg_temp.parchear('public.portal_info(text)',
  $t$      'link_resena_google', np.link_resena_google,$t$,
  $t$      'link_resena_google', np.link_resena_google,
      'marca', public.marca_negocio(np.negocio_id),$t$);

-- Al elegir con quien, la foto de cada uno. Solo con web propia: ahi el equipo ya sale con la suya; en los
-- demas negocios esa foto es de puertas adentro.
select pg_temp.parchear('public.portal_info(text)',
  $t$jsonb_build_object('id', pr.id, 'nombre', pr.nombre, 'color', pr.color)$t$,
  $t$jsonb_build_object('id', pr.id, 'nombre', pr.nombre, 'color', pr.color, 'foto',
        case when exists (select 1 from public.negocio_web w where w.negocio_id = np.negocio_id and w.activa) then pr.foto_perfil end)$t$);

-- Un servicio puntual se crea para una sola cita y puede llevar en el nombre a quien se le hizo. Ajustes dice que no sale
-- en el catalogo, y salia en las reservas, en el buscador de salones y en la ficha para Google.
select pg_temp.parchear('public.portal_info(text)',
  $t$where s.negocio_id = np.negocio_id and s.reservable_online = true and s.activo = true$t$,
  $t$where s.negocio_id = np.negocio_id and s.reservable_online = true and s.activo = true and not coalesce(s.es_puntual, false)$t$);
select pg_temp.parchear('public.salon_directorio_publico(text)',
  $t$s.activo and s.reservable_online$t$, $t$s.activo and s.reservable_online and not coalesce(s.es_puntual, false)$t$);
select pg_temp.parchear('public.buscar_salones_publico(text, text, text, double precision, double precision, integer, integer)',
  $t$s.activo and s.reservable_online$t$, $t$s.activo and s.reservable_online and not coalesce(s.es_puntual, false)$t$);
select pg_temp.parchear('public.red_falta(text)',
  $t$s.activo = true and s.reservable_online = true$t$,
  $t$s.activo = true and s.reservable_online = true and not coalesce(s.es_puntual, false)$t$);

-- Un error en una de estas paginas tambien dice de que negocio es: sale de la ruta.
select pg_temp.parchear('public.registrar_error_cliente(text,text,text,text,text,text)',
  $t$'^(?:/app)?/(?:r|resena)/([A-Za-z0-9_-]{1,60})'$t$,
  $t$'^(?:/app)?/(?:r|resena|inicio|club|tienda|domicilio)/([A-Za-z0-9_-]{1,60})'$t$);

-- Y las demas paginas que abre una clienta: su cita, un pago, un presupuesto o escribir al negocio.
select pg_temp.parchear('public.negocio_contacto_publico(text)',
  $t$    'telefono', np.telefono
  ) end$t$,
  $t$    'telefono', np.telefono,
    'marca', public.marca_negocio(np.negocio_id)
  ) end$t$);
select pg_temp.parchear('public.pago_info_publica(text)',
  $t$    'logo_url', v_logo,$t$,
  $t$    'logo_url', v_logo,
    'marca', public.marca_negocio(v_cita.negocio_id),$t$);
select pg_temp.parchear('public.presupuesto_publico(text)',
  $t$      'telefono', v_salon.telefono
    ),$t$,
  $t$      'telefono', v_salon.telefono,
      'marca', public.marca_negocio(v_pre.negocio_id)
    ),$t$);

select pg_temp.parchear('public.baja_salon_clasificacion()',
  $t$    ('conversaciones', 'borrar', true),$t$,
  $t$    ('negocio_web', 'borrar', true),
    ('conversaciones', 'borrar', true),$t$);
select pg_temp.parchear('public.baja_salon_datos(text, text)',
  $t$web = null, descripcion = null,$t$,
  $t$web = null, descripcion = null, redes = '{}'::jsonb,$t$);

select pg_temp.parchear('public.vigilancia_bd_superficie_anon()',
  $t$    'red_buscar', 'red_avisame', 'crear_cita_publica_red',$t$,
  $t$    'red_buscar', 'red_avisame', 'crear_cita_publica_red',
    -- La web de cada negocio (20261222190000): solo la de quien la tiene encendida.
    'web_negocio', 'webs_propias',$t$);
