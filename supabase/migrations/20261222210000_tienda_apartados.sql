-- La tienda del negocio: ensenar lo que vende y dejar que lo aparten (22 dic 2026)
--
-- Que es. Una pagina con los productos que el negocio marca «En la web», con su foto, su precio y lo que
-- queda. Quien quiere uno lo aparta: se le guarda hasta el cierre del siguiente dia abierto, y lo paga y lo
-- recoge en el local. Aqui no se cobra ni se envia nada.
--
-- La enciende el propio negocio (tienda_guardar), con el stock que ya lleva. Es de quien tiene inventario en
-- su plan.
--
-- Reglas que conviene no romper:
--   * Lo que queda es lo que hay menos lo apartado. Lo dice tienda_queda() y nadie mas: al apartar se mira con
--     la fila del stock bloqueada, y por eso dos personas no se llevan la misma unidad.
--   * Un apartado no es una venta: no toca el stock ni la caja. La venta es el cobro de siempre, y despues se
--     apunta aqui con tienda_cerrar().
--   * Nombre y movil se piden solo para guardarlo y se borran a los 30 dias (retencion_tecnica).

create table public.tienda_ajustes (
  negocio_id text primary key,
  abierta boolean not null default false,
  nombre text not null default 'Tienda' check (char_length(btrim(nombre)) between 1 and 24),
  nota text check (nota is null or char_length(nota) <= 240),
  dias smallint not null default 1 check (dias between 1 and 14),
  por_persona smallint not null default 3 check (por_persona between 1 and 10),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
comment on table public.tienda_ajustes is 'Un negocio que ensena en su web lo que vende. La escribe el negocio con tienda_guardar().';
comment on column public.tienda_ajustes.nombre is 'Como se llama la pagina en el menu de su web: Tienda, Cartas, Productos.';
comment on column public.tienda_ajustes.dias is 'Dias abiertos que se guarda un apartado. Con 1, hasta el cierre del siguiente dia que abra.';
comment on column public.tienda_ajustes.por_persona is 'Unidades que puede tener apartadas a la vez la misma persona.';

alter table public.productos
  add column escaparate boolean not null default false,
  add column escaparate_nota text check (escaparate_nota is null or char_length(escaparate_nota) <= 140),
  add column escaparate_desde timestamptz;
comment on column public.productos.escaparate is 'Sale en la pagina de la tienda del negocio.';
comment on column public.productos.escaparate_nota is 'Lo que hay que saber de esa unidad: estado, edicion, idioma.';
create index productos_escaparate_idx on public.productos (negocio_id, escaparate_desde desc) where escaparate;

-- La tabla de productos la escribe cualquiera del equipo, pero lo que se ensena en la calle lo decide quien lleva el
-- negocio. Sin sesion (el servidor, el alta) no hay a quien preguntar.
create function public.producto_al_escaparate()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if new.escaparate is distinct from (case when tg_op = 'UPDATE' then old.escaparate else false end)
     and (select auth.uid()) is not null and not public.club_gestor() then
    raise exception 'solo_gestor' using errcode = '42501', hint = 'Lo que sale en la web lo decide quien lleva el negocio.';
  end if;
  if new.escaparate and (tg_op = 'INSERT' or not old.escaparate) then new.escaparate_desde := now(); end if;
  return new;
end;
$function$;
create trigger producto_al_escaparate before insert or update of escaparate on public.productos
  for each row execute function public.producto_al_escaparate();

create table public.tienda_apartados (
  id uuid primary key default gen_random_uuid(),
  negocio_id text not null,
  producto_id uuid references public.productos(id) on delete set null,
  producto text not null,
  precio_cents integer not null check (precio_cents >= 0),
  unidades smallint not null default 1 check (unidades between 1 and 10),
  cliente_id uuid references public.clientes(id) on delete set null,
  nombre text check (nombre is null or char_length(nombre) <= 80),
  telefono text check (telefono is null or char_length(telefono) <= 20),
  codigo text not null check (codigo ~ '^[A-Z0-9]{4}$'),
  estado text not null default 'apartado' check (estado in ('apartado', 'vendido', 'soltado', 'caducado')),
  origen text not null default 'web' check (origen in ('web', 'club')),
  clave text check (clave is null or char_length(clave) between 8 and 60),
  creado_en timestamptz not null default now(),
  caduca_en timestamptz not null,
  cerrado_en timestamptz,
  cerrado_por uuid,
  cobro_id uuid references public.cobros(id) on delete set null
);
create unique index tienda_apartados_codigo_idx on public.tienda_apartados (negocio_id, codigo) where estado = 'apartado';
create unique index tienda_apartados_clave_idx on public.tienda_apartados (negocio_id, clave) where clave is not null;
create index tienda_apartados_producto_idx on public.tienda_apartados (producto_id) where estado = 'apartado';
create index tienda_apartados_negocio_idx on public.tienda_apartados (negocio_id, creado_en desc);
create index tienda_apartados_cliente_idx on public.tienda_apartados (cliente_id) where cliente_id is not null;
create index tienda_apartados_cobro_idx on public.tienda_apartados (cobro_id) where cobro_id is not null;
comment on table public.tienda_apartados is 'Lo que alguien ha pedido que le guarden. Su id es la llave de quien lo aparto: solo lo tiene su movil.';

-- Con RLS y sin politicas: solo se llega por las funciones.
alter table public.tienda_ajustes enable row level security;
alter table public.tienda_apartados enable row level security;
do $bloque$
declare
  v_tabla text;
begin
  foreach v_tabla in array array['tienda_ajustes', 'tienda_apartados'] loop
    execute format('revoke all on table public.%I from public, anon, authenticated', v_tabla);
    execute format('grant all on table public.%I to service_role', v_tabla);
    execute format(
      'create trigger trg_gate_suscripcion_exige_acceso before insert or update or delete on public.%I '
      'for each statement execute function public.exige_negocio_con_acceso()', v_tabla);
  end loop;
end;
$bloque$;

-- ---------------------------------------------------------------------------
-- Piezas internas
-- ---------------------------------------------------------------------------

create function public.tienda_viva(p_negocio_id text)
returns boolean
language sql
stable
set search_path to 'public'
as $function$
  select exists (select 1 from public.tienda_ajustes a join public.negocio_portal np on np.negocio_id = a.negocio_id
                  where a.negocio_id = p_negocio_id and a.abierta and np.portal_activo)
     and public.negocio_con_acceso(p_negocio_id)
     and (p_negocio_id = 'demo_salon_001' or public.plan_incluye(p_negocio_id, 'inventario'));
$function$;

-- Lo que se puede ensenar: marcado «En la web», con precio (sin el no habria que cobrar) y por unidades. De lo que se
-- mide en mililitros o gramos se vende el bote, y el stock no sabe cuantos quedan.
create function public.en_la_tienda(p public.productos)
returns boolean
language sql
immutable
set search_path to 'public'
as $function$
  select p.activo and p.escaparate and coalesce(p.precio_cents, 0) > 0 and coalesce(p.unidad_medida, 'unidades') = 'unidades';
$function$;

create function public.tienda_queda(p_producto_id uuid)
returns integer
language sql
stable
set search_path to 'public'
as $function$
  select greatest(0, coalesce((select i.unidades from public.inventario i where i.producto_id = p_producto_id limit 1), 0)
       - coalesce((select sum(a.unidades)::int from public.tienda_apartados a
                    where a.producto_id = p_producto_id and a.estado = 'apartado' and a.caduca_en > now()), 0));
$function$;

-- Hasta cuando se guarda: el cierre del dia abierto numero p_dias, contando desde el dia siguiente a p_desde. Asi lo
-- apartado un sabado por la noche no caduca un domingo con la puerta cerrada.
create function public.tienda_hasta(p_negocio_id text, p_dias integer, p_desde timestamptz default now())
returns timestamptz
language plpgsql
stable
set search_path to 'public'
as $function$
declare
  v_zona text := coalesce(public.zona_negocio(p_negocio_id), 'Europe/Madrid');
  v_dia date := (p_desde at time zone v_zona)::date;
  v_abre text;
  v_cierre text;
  v_van integer := 0;
begin
  for i in 1..60 loop
    v_dia := v_dia + 1;
    select h.apertura, h.cierre into v_abre, v_cierre from public.negocio_horarios h
     where h.negocio_id = p_negocio_id and h.dia_semana = extract(isodow from v_dia)::int - 1 and h.abierto
       and h.cierre ~ '^\d{1,2}:\d{2}'
       and not exists (select 1 from public.cierres_negocio c where c.negocio_id = p_negocio_id and c.fecha = v_dia);
    if found then
      v_van := v_van + 1;
      -- Quien cierra a medianoche o mas tarde, cierra al dia siguiente.
      if v_van >= p_dias then
        return (v_dia + v_cierre::time + case when v_abre ~ '^\d{1,2}:\d{2}' and v_cierre::time <= v_abre::time then interval '1 day' else interval '0' end)
          at time zone v_zona;
      end if;
    end if;
  end loop;
  -- Sin horario puesto no se sabe cuando abre: dias de reloj.
  return p_desde + make_interval(days => p_dias);
end;
$function$;

create or replace function public.paginas_negocio(p_negocio_id text)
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
    'club', exists (select 1 from public.club_ajustes a where a.negocio_id = p_negocio_id and a.activo and a.abierto),
    'tienda', (select a.nombre from public.tienda_ajustes a
                where a.negocio_id = p_negocio_id and public.tienda_viva(p_negocio_id)
                  and exists (select 1 from public.productos p where p.negocio_id = p_negocio_id and p.escaparate and public.en_la_tienda(p))));
$function$;

create function public.tienda_ficha(p public.tienda_apartados)
returns jsonb
language sql
stable
set search_path to 'public'
as $function$
  select jsonb_build_object(
    'id', p.id, 'codigo', p.codigo, 'producto', p.producto, 'producto_id', p.producto_id, 'precio_cents', p.precio_cents,
    'unidades', p.unidades, 'hasta', p.caduca_en,
    'estado', case when p.estado = 'apartado' and p.caduca_en <= now() then 'caducado' else p.estado end);
$function$;

-- ---------------------------------------------------------------------------
-- Lo publico
-- ---------------------------------------------------------------------------

create function public.tienda_publica(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $function$
  select public.marca_negocio(np.negocio_id) || jsonb_build_object(
    'tienda', jsonb_build_object('nombre', a.nombre, 'nota', a.nota, 'por_persona', a.por_persona,
                                 'hasta', public.tienda_hasta(np.negocio_id, a.dias)),
    'zona', public.zona_negocio(np.negocio_id),
    'captcha_site_key', np.captcha_site_key,
    -- Con el club abierto, lo que se compra aqui tambien da fichas.
    'fichas_por_euro', (select k.por_euro_tienda from public.club_ajustes k
                         where k.negocio_id = np.negocio_id and k.activo and k.abierto and k.por_euro_tienda > 0),
    'productos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', x.id, 'nombre', x.nombre, 'detalle', x.descripcion, 'nota', x.escaparate_nota, 'categoria', x.categoria,
               'precio_cents', x.precio_cents, 'imagen', x.imagen_url, 'quedan', least(x.quedan, 6), 'desde', x.escaparate_desde)
             order by x.quedan > 0 desc, x.escaparate_desde desc nulls last, x.nombre)
        from (select p.*, public.tienda_queda(p.id) as quedan
                from public.productos p
               where p.negocio_id = np.negocio_id and p.escaparate and public.en_la_tienda(p)
               order by p.escaparate_desde desc nulls last limit 500) x), '[]'::jsonb))
    from public.negocio_portal np
    join public.tienda_ajustes a on a.negocio_id = np.negocio_id
   where np.slug = lower(btrim(p_slug)) and public.tienda_viva(np.negocio_id);
$function$;

-- Con la llave del club no se pregunta nada: ya se sabe quien es. Sin ella hacen falta nombre y movil, y la
-- misma comprobacion de que no es un robot que al reservar.
create function public.tienda_apartar(
  p_slug text, p_producto_id uuid, p_unidades integer, p_clave text, p_llave text default null,
  p_nombre text default null, p_telefono text default null, p_captcha_token text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_ip text := public.request_ip();
  v_negocio text;
  v_captcha boolean;
  v_a public.tienda_ajustes%rowtype;
  v_p public.productos%rowtype;
  v_s public.club_socios%rowtype;
  v_x public.tienda_apartados%rowtype;
  v_uds integer := coalesce(p_unidades, 1);
  v_cliente uuid;
  v_nombre text := nullif(btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g')), '');
  v_tel text;
  v_tiene integer;
  v_quedan integer;
begin
  select np.negocio_id, coalesce(np.captcha_activo, false) into v_negocio, v_captcha
    from public.negocio_portal np where np.slug = lower(btrim(p_slug)) and np.portal_activo;
  if v_negocio is null or not public.tienda_viva(v_negocio) then return jsonb_build_object('error', 'cerrada'); end if;
  if coalesce(p_clave, '') !~ '^[A-Za-z0-9_-]{8,60}$' then return jsonb_build_object('error', 'clave'); end if;

  -- El mismo envio otra vez, porque se corto la red: se contesta lo mismo. En fila, que el primero puede seguir en marcha y
  -- este veria agotado, o el tope de la persona, por lo que esta a punto de apartar aquel.
  perform pg_advisory_xact_lock(hashtextextended('tienda-clave:' || v_negocio || ':' || p_clave, 0));
  select * into v_x from public.tienda_apartados t where t.negocio_id = v_negocio and t.clave = p_clave;
  if found then return public.tienda_ficha(v_x); end if;

  if v_uds not between 1 and 10 then return jsonb_build_object('error', 'unidades'); end if;
  -- Holgado a proposito: el wifi del local, o media ciudad con la misma compania de movil, son una sola conexion. A cada
  -- persona la frenan su tope de unidades y la comprobacion de que no es un robot.
  if not public.rate_limit_ok('tienda_apartar_ip', v_negocio || ':' || v_ip, 60, interval '1 hour')
     or (select count(*) from public.tienda_apartados t where t.negocio_id = v_negocio and t.creado_en > now() - interval '1 hour') >= 400 then
    return jsonb_build_object('error', 'limite');
  end if;

  if p_llave is not null then
    v_s := public.club_socio_de(p_llave);
    if v_s.id is null or v_s.negocio_id <> v_negocio then return jsonb_build_object('error', 'llave'); end if;
    select c.id, c.nombre, c.telefono into v_cliente, v_nombre, v_tel from public.clientes c where c.id = v_s.cliente_id;
  else
    if v_nombre is null or char_length(v_nombre) not between 2 and 80 then return jsonb_build_object('error', 'nombre'); end if;
    v_tel := public.normalizar_telefono(p_telefono);
    if coalesce(v_tel, '') !~ '^[0-9]{9,15}$' then return jsonb_build_object('error', 'telefono'); end if;
    if v_captcha and coalesce(auth.role(), '') = 'anon'
       and (nullif(btrim(coalesce(p_captcha_token, '')), '') is null or not public.consumir_captcha_token(p_captcha_token)) then
      return jsonb_build_object('error', 'captcha');
    end if;
    select c.id into v_cliente from public.clientes c
     where c.negocio_id = v_negocio and public.normalizar_telefono(c.telefono) = v_tel order by c.created_at limit 1;
  end if;
  -- A quien el negocio tiene bloqueado se le dice lo mismo que a cualquiera cuando algo no se puede.
  if exists (select 1 from public.clientes c where c.id = v_cliente and c.bloqueado) then
    return jsonb_build_object('error', 'limite');
  end if;

  select * into v_a from public.tienda_ajustes where negocio_id = v_negocio;
  select * into v_p from public.productos p where p.id = p_producto_id and p.negocio_id = v_negocio and public.en_la_tienda(p);
  if not found then return jsonb_build_object('error', 'producto'); end if;

  -- Quien aparta y quien cobra se ponen a la cola en la misma fila.
  perform 1 from public.inventario i where i.producto_id = v_p.id for update;
  v_quedan := public.tienda_queda(v_p.id);
  if v_quedan < v_uds then return jsonb_build_object('error', 'agotado', 'quedan', least(v_quedan, 6)); end if;

  perform pg_advisory_xact_lock(hashtextextended('tienda:' || v_negocio || ':' || coalesce(v_cliente::text, v_tel), 0));
  select coalesce(sum(t.unidades), 0) into v_tiene from public.tienda_apartados t
   where t.negocio_id = v_negocio and t.estado = 'apartado' and t.caduca_en > now()
     and (t.cliente_id = v_cliente or public.normalizar_telefono(t.telefono) = public.normalizar_telefono(v_tel));
  if v_tiene + v_uds > v_a.por_persona then return jsonb_build_object('error', 'tope', 'por_persona', v_a.por_persona); end if;

  for i in 1..20 loop
    begin
      insert into public.tienda_apartados (negocio_id, producto_id, producto, precio_cents, unidades, cliente_id, nombre, telefono,
                                           codigo, origen, clave, caduca_en)
      values (v_negocio, v_p.id, v_p.nombre, v_p.precio_cents, v_uds, v_cliente, left(v_nombre, 80), left(v_tel, 20),
              public.club_letras(4), case when p_llave is not null then 'club' else 'web' end, p_clave,
              public.tienda_hasta(v_negocio, v_a.dias))
      returning * into v_x;
      return public.tienda_ficha(v_x);
    exception when unique_violation then
      select * into v_x from public.tienda_apartados t where t.negocio_id = v_negocio and t.clave = p_clave;
      if found then return public.tienda_ficha(v_x); end if;
    end;
  end loop;
  return jsonb_build_object('error', 'limite');
end;
$function$;

-- Lo que ha apartado este movil: guarda los id, que nadie puede adivinar.
create function public.tienda_mios(p_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if not public.rate_limit_ok('tienda_mios', public.request_ip(), 60, interval '1 minute') then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(public.tienda_ficha(t) order by t.creado_en desc) from public.tienda_apartados t
     where t.id = any (p_ids[1:20]) and t.creado_en > now() - interval '30 days'), '[]'::jsonb);
end;
$function$;

create function public.tienda_soltar(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_x public.tienda_apartados%rowtype;
begin
  if not public.rate_limit_ok('tienda_soltar', public.request_ip(), 30, interval '1 minute') then
    return jsonb_build_object('error', 'limite');
  end if;
  update public.tienda_apartados set estado = 'soltado', cerrado_en = now() where id = p_id and estado = 'apartado' returning * into v_x;
  if not found then select * into v_x from public.tienda_apartados where id = p_id; end if;
  if v_x.id is null then return jsonb_build_object('error', 'apartado'); end if;
  return public.tienda_ficha(v_x);
end;
$function$;

-- ---------------------------------------------------------------------------
-- Lo del negocio
-- ---------------------------------------------------------------------------

-- Como esta ahora mismo lo que alguien aparto: puede haberse vendido en caja o dado de baja mientras tanto.
create function public.tienda_como_esta(p_producto_id uuid)
returns jsonb
language sql
stable
set search_path to 'public'
as $function$
  select jsonb_build_object(
    'en_stock', (select i.unidades from public.inventario i where i.producto_id = p_producto_id limit 1),
    'libres', public.tienda_queda(p_producto_id),
    'a_la_venta', exists (select 1 from public.productos p where p.id = p_producto_id and public.en_la_tienda(p)));
$function$;

create function public.tienda_panel()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_negocio text := public.my_negocio_id_text();
begin
  perform public.exige_mi_negocio(v_negocio, false);
  return jsonb_build_object(
    'ajustes', coalesce((select to_jsonb(a) - 'negocio_id' - 'creado_en' - 'actualizado_en' from public.tienda_ajustes a where a.negocio_id = v_negocio),
                        jsonb_build_object('abierta', false, 'nombre', 'Tienda', 'nota', null, 'dias', 1, 'por_persona', 3)),
    'viva', public.tienda_viva(v_negocio),
    'marca', public.marca_negocio(v_negocio),
    'en_la_web', (select count(*) from public.productos p where p.negocio_id = v_negocio and p.escaparate and public.en_la_tienda(p)),
    'apartados', coalesce((
      select jsonb_agg(public.tienda_ficha(t) || jsonb_build_object(
               'nombre', coalesce(c.nombre, t.nombre), 'telefono', coalesce(t.telefono, c.telefono), 'cliente_id', t.cliente_id,
               'origen', t.origen, 'creado_en', t.creado_en) || public.tienda_como_esta(t.producto_id) order by t.caduca_en, t.creado_en)
        from public.tienda_apartados t left join public.clientes c on c.id = t.cliente_id
       where t.negocio_id = v_negocio and t.estado = 'apartado' and t.caduca_en > now()), '[]'::jsonb),
    'ultimos', coalesce((
      select jsonb_agg(x.j order by x.cuando desc) from (
        select public.tienda_ficha(t) || jsonb_build_object('nombre', coalesce(c.nombre, t.nombre), 'cliente_id', t.cliente_id,
                                                            'cuando', coalesce(t.cerrado_en, t.caduca_en))
                 || public.tienda_como_esta(t.producto_id) as j,
               coalesce(t.cerrado_en, t.caduca_en) as cuando
          from public.tienda_apartados t left join public.clientes c on c.id = t.cliente_id
         where t.negocio_id = v_negocio and (t.estado <> 'apartado' or t.caduca_en <= now())
         order by coalesce(t.cerrado_en, t.caduca_en) desc limit 20) x), '[]'::jsonb));
end;
$function$;

create function public.tienda_guardar(p_cambios jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_negocio text := public.my_negocio_id_text();
  v public.tienda_ajustes%rowtype;
  v_estaba boolean;
begin
  perform public.exige_mi_negocio(v_negocio, true);
  if v_negocio <> 'demo_salon_001' and not public.plan_incluye(v_negocio, 'inventario') then
    return jsonb_build_object('error', 'plan');
  end if;
  insert into public.tienda_ajustes (negocio_id) values (v_negocio) on conflict do nothing;
  select * into v from public.tienda_ajustes where negocio_id = v_negocio for update;
  v_estaba := v.abierta;
  begin
    v := jsonb_populate_record(v, (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(coalesce(p_cambios, '{}'::jsonb)) e
           where e.key in ('abierta', 'nombre', 'nota', 'dias', 'por_persona')));
    v.nota := nullif(btrim(coalesce(v.nota, '')), '');
    -- Solo para abrirla. Si ya lo estaba y se apaga el portal, lo demas se sigue pudiendo cambiar.
    if v.abierta and not v_estaba and not exists (select 1 from public.negocio_portal np where np.negocio_id = v_negocio and np.portal_activo and coalesce(np.slug, '') <> '') then
      return jsonb_build_object('error', 'sin_portal');
    end if;
    update public.tienda_ajustes set abierta = v.abierta, nombre = btrim(v.nombre), nota = v.nota, dias = v.dias,
           por_persona = v.por_persona, actualizado_en = now()
     where negocio_id = v_negocio;
  exception when check_violation or not_null_violation or numeric_value_out_of_range or invalid_text_representation then
    return jsonb_build_object('error', 'valor');
  end;
  return public.tienda_panel();
end;
$function$;

-- Lo atiende cualquiera del equipo: vendido (con su cobro), soltado, o un dia mas.
create function public.tienda_cerrar(p_id uuid, p_como text, p_cobro_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_x public.tienda_apartados%rowtype;
begin
  select * into v_x from public.tienda_apartados where id = p_id for update;
  if not found then return jsonb_build_object('error', 'apartado'); end if;
  perform public.exige_mi_negocio(v_x.negocio_id, false);
  if p_como not in ('vendido', 'soltado', 'un_dia_mas') then return jsonb_build_object('error', 'como'); end if;
  -- Uno caducado se puede vender igual: ha venido a por el un rato tarde y aqui sigue.
  if v_x.estado <> 'apartado' and not (v_x.estado = 'caducado' and p_como <> 'soltado') then
    -- El mismo cobro otra vez, porque se corto la red. Asi «cerrado» y «vendido» quiere decir que hay otro cobro.
    if p_como = 'vendido' and v_x.estado = 'vendido' and v_x.cobro_id = p_cobro_id then return public.tienda_ficha(v_x); end if;
    return jsonb_build_object('error', 'cerrado', 'estado', v_x.estado);
  end if;
  if p_como = 'un_dia_mas' then
    -- Si ya habia caducado, su unidad volvio a estar a la venta: se le guarda otra vez solo si sigue ahi.
    if v_x.estado = 'caducado' or v_x.caduca_en <= now() then
      perform 1 from public.inventario i where i.producto_id = v_x.producto_id for update;
      if public.tienda_queda(v_x.producto_id) < v_x.unidades then return jsonb_build_object('error', 'agotado'); end if;
    end if;
    update public.tienda_apartados
       set estado = 'apartado', cerrado_en = null, cerrado_por = null,
           -- El siguiente dia que abra. Seis horas menos, por quien cierra de madrugada: sigue siendo la noche de ese dia.
           caduca_en = public.tienda_hasta(v_x.negocio_id, 1, greatest(v_x.caduca_en - interval '6 hours', now()))
     where id = p_id returning * into v_x;
  else
    if p_cobro_id is not null and not exists (select 1 from public.cobros k where k.id = p_cobro_id and k.negocio_id = v_x.negocio_id) then
      return jsonb_build_object('error', 'cobro');
    end if;
    update public.tienda_apartados set estado = p_como, cerrado_en = now(), cerrado_por = (select auth.uid()), cobro_id = p_cobro_id
     where id = p_id returning * into v_x;
  end if;
  return public.tienda_ficha(v_x);
end;
$function$;

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------

revoke all on function public.producto_al_escaparate() from public, anon, authenticated;
revoke all on function public.en_la_tienda(public.productos) from public, anon, authenticated;
revoke all on function public.tienda_viva(text) from public, anon, authenticated;
revoke all on function public.tienda_queda(uuid) from public, anon, authenticated;
revoke all on function public.tienda_hasta(text, integer, timestamptz) from public, anon, authenticated;
revoke all on function public.tienda_ficha(public.tienda_apartados) from public, anon, authenticated;
revoke all on function public.tienda_como_esta(uuid) from public, anon, authenticated;
revoke all on function public.tienda_publica(text) from public, anon, authenticated;
revoke all on function public.tienda_apartar(text, uuid, integer, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.tienda_mios(uuid[]) from public, anon, authenticated;
revoke all on function public.tienda_soltar(uuid) from public, anon, authenticated;
revoke all on function public.tienda_panel() from public, anon, authenticated;
revoke all on function public.tienda_guardar(jsonb) from public, anon, authenticated;
revoke all on function public.tienda_cerrar(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.en_la_tienda(public.productos), public.tienda_viva(text), public.tienda_queda(uuid), public.tienda_hasta(text, integer, timestamptz),
  public.tienda_ficha(public.tienda_apartados), public.tienda_como_esta(uuid) to service_role;
-- Publicas: la tienda de quien la ha abierto, y apartar en ella. Con tope por conexion, por persona y por negocio.
grant execute on function public.tienda_publica(text) to anon, authenticated, service_role;
grant execute on function public.tienda_apartar(text, uuid, integer, text, text, text, text, text) to anon, authenticated, service_role;
grant execute on function public.tienda_mios(uuid[]) to anon, authenticated, service_role;
grant execute on function public.tienda_soltar(uuid) to anon, authenticated, service_role;
grant execute on function public.tienda_panel() to authenticated, service_role;
grant execute on function public.tienda_guardar(jsonb) to authenticated, service_role;
grant execute on function public.tienda_cerrar(uuid, text, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Lo que ya existia y ahora tiene que saber de la tienda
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

-- La campana: lo apartado es alguien que va a venir. Sin el stock en el plan no se podria ni abrir, y no se avisa.
select pg_temp.parchear('public.avisos_del_negocio()',
  $t$    'mensajes_sin_leer', ($t$,
  $t$    'apartados', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'producto', t.producto, 'unidades', t.unidades, 'nombre', coalesce(cl.nombre, t.nombre),
                                          'creado_en', t.creado_en, 'hasta', t.caduca_en) order by t.creado_en desc)
      from public.tienda_apartados t left join public.clientes cl on cl.id = t.cliente_id
      where t.negocio_id = v_negocio and t.estado = 'apartado' and t.caduca_en > v_ahora
        and (v_negocio = 'demo_salon_001' or public.plan_incluye(v_negocio, 'inventario'))), '[]'::jsonb),
    'mensajes_sin_leer', ($t$);

select pg_temp.parchear('public.fusionar_clientes(uuid, uuid)',
  $t$  update public.cliente_contactos     set cliente_id = p_maestro where cliente_id = p_duplicado;$t$,
  $t$  update public.cliente_contactos     set cliente_id = p_maestro where cliente_id = p_duplicado;
  update public.tienda_apartados      set cliente_id = p_maestro where cliente_id = p_duplicado;$t$);

select pg_temp.parchear('public.anonimizar_cliente_datos(text, uuid)',
  $t$  delete from cliente_contactos where cliente_id = p_cliente_id and negocio_id = p_negocio_id;$t$,
  $t$  update tienda_apartados set nombre = null, telefono = null, cliente_id = null
   where negocio_id = p_negocio_id
     and (cliente_id = p_cliente_id or public.normalizar_telefono(telefono) = v_tel);
  delete from cliente_contactos where cliente_id = p_cliente_id and negocio_id = p_negocio_id;$t$);

select pg_temp.parchear('public.exportar_datos_cliente(uuid)',
  $t$    'recompensas', coalesce((select jsonb_agg(to_jsonb(rc)) from recompensas_canjeadas rc$t$,
  $t$    'apartados', coalesce((select jsonb_agg(jsonb_build_object('producto', t.producto, 'precio_cents', t.precio_cents,
                                                               'estado', t.estado, 'cuando', t.creado_en) order by t.creado_en)
                             from tienda_apartados t where t.cliente_id = p_cliente_id and t.negocio_id = v_negocio_id), '[]'::jsonb),
    'recompensas', coalesce((select jsonb_agg(to_jsonb(rc)) from recompensas_canjeadas rc$t$);

select pg_temp.parchear('public.baja_salon_clasificacion()',
  $t$    ('conversaciones', 'borrar', true),$t$,
  $t$    ('tienda_apartados', 'borrar', true),
    ('conversaciones', 'borrar', true),$t$);
select pg_temp.parchear('public.baja_salon_clasificacion()',
  $t$    ('comisiones', 'sin_datos', true),$t$,
  $t$    ('tienda_ajustes', 'sin_datos', false),
    ('comisiones', 'sin_datos', true),$t$);

select pg_temp.parchear('public.retencion_tecnica()',
  $t$  return jsonb_build_object('cron'$t$,
  $t$  -- Lo apartado: se da por caducado al dia siguiente, y a los 30 dias se va el nombre y el movil.
  update public.tienda_apartados set estado = 'caducado', cerrado_en = caduca_en
   where estado = 'apartado' and caduca_en < now() - interval '12 hours';
  update public.tienda_apartados set nombre = null, telefono = null
   where estado <> 'apartado' and coalesce(cerrado_en, caduca_en) < now() - interval '30 days'
     and (nombre is not null or telefono is not null);

  return jsonb_build_object('cron'$t$);

select pg_temp.parchear('public.vigilancia_bd()',
  $t$'vigilancia_bd', 'red_buscar', 'red_avisame',$t$,
  $t$'vigilancia_bd', 'red_buscar', 'red_avisame', 'tienda_mios', 'tienda_soltar',$t$);
select pg_temp.parchear('public.vigilancia_bd_superficie_anon()',
  $t$    'red_buscar', 'red_avisame', 'crear_cita_publica_red',$t$,
  $t$    'red_buscar', 'red_avisame', 'crear_cita_publica_red',
    -- La tienda (20261222210000): ver lo que hay y apartarlo. Lo propio se abre con un id que solo tiene su movil.
    'tienda_publica', 'tienda_apartar', 'tienda_mios', 'tienda_soltar',$t$);
