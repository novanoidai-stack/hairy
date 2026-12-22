-- Club de fichas: cada cobro da fichas, y las fichas se cambian por premios o se juegan (22 dic 2026)
--
-- Que es. Una tarjeta de sellos que no se pierde. Al cobrar se apuntan fichas solas; con ellas se
-- cogen premios del mostrador (con unidades al mes y limite por persona) o se juegan en la mesa.
--
-- Nace apagado: sin una fila en club_ajustes, que solo crea el staff (staff_club), no hay club y
-- ningun negocio ve nada nuevo.
--
-- Reglas que conviene no romper:
--   * Las fichas no se compran, no se pasan de una persona a otra y no se cambian por dinero. Vender
--     fichas o tiradas lo convertiria en una rifa. No hay ninguna funcion que lo haga: no la anadas.
--   * Todo movimiento pasa por club_mover(): bloquea a la persona, apunta y cambia el saldo en la
--     misma transaccion. Nadie mas escribe en saldo ni en club_movimientos.
--   * La tirada la decide el servidor antes de que la pantalla la anime (club_azar).
--   * La mesa es para mayores de edad confirmados en el local. Los menores ganan fichas y las cambian
--     en el mostrador, pero para ellos la mesa no existe.
--   * La mesa la abre el negocio, pero cada juego lo deja abrir antes el staff (club_ajustes.juegos), con un
--     si por escrito de quien lleve lo legal: en varias comunidades la ruleta solo la pueden ofrecer los
--     casinos, aunque las fichas sean de regalo. Sin ese permiso solo la prueban los de la casa.
--   * Un fallo aqui no puede impedir cobrar: el disparador de cobros se traga el error y lo deja en el
--     registro.
--   * Se entra con una llave personal que da el local en mano (un QR al cobrar) o manda la propia
--     persona que atiende. No hay contrasenas ni mensajes automaticos.
--
-- Tablas, todas con RLS y sin ninguna politica: solo se leen y se escriben por estas funciones.
--   club_ajustes       como es el club de cada negocio.
--   club_socios        una persona en el club: su llave, su saldo y si es mayor de edad.
--   club_movimientos   cada ficha, de donde salio y adonde fue. El saldo es su suma.
--   club_premios       el mostrador.
--   club_vales         lo que se ha cogido: un codigo que el local marca al darlo.
--   club_partidas      cada jugada, con lo apostado, lo ganado y lo que salio.
--   club_manos         la carta que hay boca arriba en «mayor o menor» y el bote en juego.
--   club_codigos       codigos de fichas para decir en un directo.
--   club_invitaciones  quien trajo a quien.
--   club_cartas        lo que puede salir en un sobre.
--   club_sobres        un sobre por corte pagado.

-- ---------------------------------------------------------------------------
-- 1. Tablas
-- ---------------------------------------------------------------------------

create table public.club_ajustes (
  negocio_id text primary key,
  activo boolean not null default false,
  abierto boolean not null default false,
  por_euro smallint not null default 10 check (por_euro between 0 and 100),
  por_euro_tienda smallint not null default 5 check (por_euro_tienda between 0 and 100),
  por_reservar smallint not null default 20 check (por_reservar between 0 and 500),
  bienvenida smallint not null default 50 check (bienvenida between 0 and 1000),
  por_amigo smallint not null default 200 check (por_amigo between 0 and 2000),
  amigo_nuevo smallint not null default 100 check (amigo_nuevo between 0 and 2000),
  caduca_meses smallint not null default 6 check (caduca_meses between 1 and 36),
  vale_dias smallint not null default 30 check (vale_dias between 7 and 180),
  mesa boolean not null default false,
  juegos text[] not null default '{}' check (juegos <@ array['ruleta', 'cartas']::text[]),
  tope_tirada integer not null default 100 check (tope_tirada between 5 and 1000),
  tope_numero integer not null default 20 check (tope_numero between 5 and 1000),
  tope_dia integer not null default 1000 check (tope_dia between 50 and 100000),
  sobres boolean not null default false,
  sobre_dias smallint not null default 60 check (sobre_dias between 7 and 365),
  coleccion_premio_id uuid,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
comment on table public.club_ajustes is
  'Un negocio con club de fichas. La fila solo la crea el staff (staff_club); lo demas lo decide el negocio.';
comment on column public.club_ajustes.activo is 'Encendido por el staff. Con el club encendido, cobrar da fichas.';
comment on column public.club_ajustes.abierto is
  'La pagina del club esta abierta a todo el mundo. Cerrada, solo entran las personas marcadas como de la casa.';
comment on column public.club_ajustes.mesa is
  'La mesa esta abierta a los clientes mayores de edad. Cerrada, solo la prueban los de la casa.';
comment on column public.club_ajustes.juegos is
  'Los juegos que el staff ha dejado abrir a clientes, con un si legal por escrito. Vacio: la mesa no se puede abrir.';

create table public.club_socios (
  id uuid primary key default gen_random_uuid(),
  negocio_id text not null,
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  llave text not null default encode(extensions.gen_random_bytes(18), 'hex'),
  codigo text not null check (codigo ~ '^[A-Z0-9]{5}$'),
  saldo integer not null default 0 check (saldo >= 0),
  mayor_edad boolean,
  de_la_casa boolean not null default false,
  bloqueado boolean not null default false,
  alta_en timestamptz not null default now(),
  entro_en timestamptz,
  ultima_visita timestamptz not null default now(),
  unique (negocio_id, cliente_id),
  unique (negocio_id, codigo)
);
create unique index club_socios_llave_idx on public.club_socios (llave);
create index club_socios_cliente_idx on public.club_socios (cliente_id);
comment on column public.club_socios.llave is
  'Lo que lleva su enlace personal. Quien la tiene es esa persona: se cambia desde su ficha si la pierde.';
comment on column public.club_socios.codigo is 'Codigo corto para invitar a un amigo. Se puede decir en voz alta: no abre nada.';
comment on column public.club_socios.mayor_edad is 'Lo confirma quien atiende. Null: nadie lo ha mirado, y entonces no hay mesa.';
comment on column public.club_socios.de_la_casa is 'Del equipo: entra y prueba la mesa aunque el club o la mesa esten cerrados.';

create table public.club_movimientos (
  id bigint generated always as identity primary key,
  negocio_id text not null,
  socio_id uuid not null references public.club_socios(id) on delete cascade,
  fichas integer not null check (fichas <> 0),
  motivo text not null check (motivo in (
    'cobro', 'tienda', 'reserva', 'bienvenida', 'amigo', 'amigo_nuevo', 'codigo', 'mesa', 'cartas', 'sobre',
    'canje', 'canje_devuelto', 'caducidad', 'anulacion', 'ajuste', 'fusion')),
  ref text check (ref is null or char_length(ref) <= 80),
  nota text check (nota is null or char_length(nota) <= 160),
  autor uuid,
  creado_en timestamptz not null default now()
);
create unique index club_movimientos_una_vez_idx on public.club_movimientos (socio_id, motivo, ref) where ref is not null;
create index club_movimientos_socio_idx on public.club_movimientos (socio_id, id desc);
create index club_movimientos_negocio_idx on public.club_movimientos (negocio_id, creado_en);

create table public.club_premios (
  id uuid primary key default gen_random_uuid(),
  negocio_id text not null,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 60),
  detalle text check (detalle is null or char_length(detalle) <= 120),
  tipo text not null default 'otro' check (tipo in ('servicio', 'descuento', 'producto', 'otro')),
  servicio_id uuid references public.servicios(id) on delete set null,
  producto_id uuid references public.productos(id) on delete set null,
  importe_cents integer check (importe_cents is null or importe_cents between 1 and 100000),
  fichas integer not null check (fichas between 1 and 100000),
  al_mes integer check (al_mes is null or al_mes between 0 and 10000),
  por_persona smallint not null default 1 check (por_persona between 1 and 31),
  coste_cents integer not null default 0 check (coste_cents between 0 and 100000),
  activo boolean not null default true,
  orden smallint not null default 0,
  creado_en timestamptz not null default now(),
  check (tipo <> 'descuento' or importe_cents is not null)
);
create index club_premios_negocio_idx on public.club_premios (negocio_id, orden);
create index club_premios_servicio_idx on public.club_premios (servicio_id);
create index club_premios_producto_idx on public.club_premios (producto_id);
comment on column public.club_premios.al_mes is 'Unidades que se pueden coger al mes entre todos. Null: sin tope.';
comment on column public.club_premios.por_persona is 'Veces al mes que lo puede canjear la misma persona. Lo que le toca en un sobre va aparte.';
comment on column public.club_premios.coste_cents is 'Lo que le cuesta al negocio. Solo para sus cuentas: nunca sale en la pagina.';

alter table public.club_ajustes
  add constraint club_ajustes_coleccion_fk foreign key (coleccion_premio_id) references public.club_premios(id) on delete set null;
create index club_ajustes_coleccion_idx on public.club_ajustes (coleccion_premio_id);

create table public.club_vales (
  id uuid primary key default gen_random_uuid(),
  negocio_id text not null,
  socio_id uuid references public.club_socios(id) on delete set null,
  premio_id uuid references public.club_premios(id) on delete set null,
  nombre text not null,
  tipo text not null,
  servicio_id uuid,
  producto_id uuid,
  importe_cents integer,
  coste_cents integer not null default 0,
  fichas integer not null default 0 check (fichas >= 0),
  origen text not null default 'mostrador' check (origen in ('mostrador', 'sobre', 'coleccion', 'regalo')),
  codigo text not null check (codigo ~ '^[A-Z0-9]{4,6}$'),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'usado', 'caducado', 'anulado')),
  clave text,
  creado_en timestamptz not null default now(),
  caduca_en timestamptz not null,
  usado_en timestamptz,
  usado_por uuid,
  cobro_id uuid references public.cobros(id) on delete set null
);
create unique index club_vales_codigo_idx on public.club_vales (negocio_id, codigo) where estado = 'pendiente';
create unique index club_vales_clave_idx on public.club_vales (socio_id, clave) where clave is not null;
create index club_vales_socio_idx on public.club_vales (socio_id, estado);
create index club_vales_premio_idx on public.club_vales (premio_id, creado_en);
create index club_vales_cobro_idx on public.club_vales (cobro_id) where cobro_id is not null;

create table public.club_partidas (
  id bigint generated always as identity primary key,
  negocio_id text not null,
  socio_id uuid not null references public.club_socios(id) on delete cascade,
  juego text not null check (juego in ('ruleta', 'cartas')),
  apuesta integer not null check (apuesta > 0),
  premio integer not null default 0 check (premio >= 0),
  abierta boolean not null default false,
  detalle jsonb not null default '{}'::jsonb,
  clave text not null check (char_length(clave) between 8 and 60),
  creado_en timestamptz not null default now(),
  unique (socio_id, clave)
);
create index club_partidas_socio_idx on public.club_partidas (socio_id, creado_en desc);
create index club_partidas_negocio_idx on public.club_partidas (negocio_id, creado_en);

create table public.club_manos (
  socio_id uuid primary key references public.club_socios(id) on delete cascade,
  carta smallint not null check (carta between 1 and 13),
  partida_id bigint references public.club_partidas(id) on delete cascade,
  bote integer not null default 0 check (bote >= 0),
  racha smallint not null default 0 check (racha between 0 and 5),
  ultima_clave text,
  ultima jsonb
);
create index club_manos_partida_idx on public.club_manos (partida_id);

create table public.club_codigos (
  id uuid primary key default gen_random_uuid(),
  negocio_id text not null,
  codigo text not null check (codigo ~ '^[A-Z0-9]{3,16}$'),
  fichas smallint not null default 25 check (fichas between 1 and 500),
  max_usos integer check (max_usos is null or max_usos between 1 and 100000),
  desde timestamptz not null default now(),
  hasta timestamptz not null,
  creado_por uuid,
  unique (negocio_id, codigo)
);

create table public.club_invitaciones (
  id uuid primary key default gen_random_uuid(),
  negocio_id text not null,
  socio_id uuid not null references public.club_socios(id) on delete cascade,
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  creada_en timestamptz not null default now(),
  pagada_en timestamptz,
  unique (negocio_id, cliente_id)
);
create index club_invitaciones_socio_idx on public.club_invitaciones (socio_id);
create index club_invitaciones_cliente_idx on public.club_invitaciones (cliente_id);

create table public.club_cartas (
  id uuid primary key default gen_random_uuid(),
  negocio_id text not null,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 40),
  detalle text check (detalle is null or char_length(detalle) <= 80),
  tipo text not null check (tipo in ('fichas', 'premio', 'coleccion')),
  fichas smallint check (fichas is null or fichas between 1 and 5000),
  premio_id uuid references public.club_premios(id) on delete cascade,
  imagen_url text check (imagen_url is null or (imagen_url ~ '^https://' and char_length(imagen_url) <= 400)),
  peso smallint not null default 10 check (peso between 0 and 1000),
  al_mes integer check (al_mes is null or al_mes between 0 and 10000),
  activo boolean not null default true,
  orden smallint not null default 0,
  creado_en timestamptz not null default now(),
  check (tipo <> 'fichas' or fichas is not null),
  check (tipo <> 'premio' or premio_id is not null)
);
create index club_cartas_negocio_idx on public.club_cartas (negocio_id, orden);
create index club_cartas_premio_idx on public.club_cartas (premio_id);
comment on column public.club_cartas.peso is 'Cuanto sale respecto a las demas. Con pesos 30 y 10, la primera sale el triple.';

create table public.club_sobres (
  id uuid primary key default gen_random_uuid(),
  negocio_id text not null,
  socio_id uuid not null references public.club_socios(id) on delete cascade,
  cobro_id uuid references public.cobros(id) on delete set null,
  cartas jsonb,
  creado_en timestamptz not null default now(),
  caduca_en timestamptz not null,
  abierto_en timestamptz,
  gastado boolean not null default false
);
create unique index club_sobres_cobro_idx on public.club_sobres (cobro_id) where cobro_id is not null;
create index club_sobres_socio_idx on public.club_sobres (socio_id, abierto_en);
create index club_sobres_negocio_idx on public.club_sobres (negocio_id, abierto_en);
comment on column public.club_sobres.gastado is 'Sus cartas de coleccion ya se cambiaron por el premio de completarla.';

-- Con RLS y sin politicas: solo se llega por las funciones.
alter table public.club_ajustes enable row level security;
alter table public.club_socios enable row level security;
alter table public.club_movimientos enable row level security;
alter table public.club_premios enable row level security;
alter table public.club_vales enable row level security;
alter table public.club_partidas enable row level security;
alter table public.club_manos enable row level security;
alter table public.club_codigos enable row level security;
alter table public.club_invitaciones enable row level security;
alter table public.club_cartas enable row level security;
alter table public.club_sobres enable row level security;
do $bloque$
declare
  v_tabla text;
begin
  foreach v_tabla in array array['club_ajustes', 'club_socios', 'club_movimientos', 'club_premios', 'club_vales',
    'club_partidas', 'club_manos', 'club_codigos', 'club_invitaciones', 'club_cartas', 'club_sobres'] loop
    execute format('revoke all on table public.%I from public, anon, authenticated', v_tabla);
    execute format('grant all on table public.%I to service_role', v_tabla);
    execute format(
      'create trigger trg_gate_suscripcion_exige_acceso before insert or update or delete on public.%I '
      'for each statement execute function public.exige_negocio_con_acceso()', v_tabla);
  end loop;
end;
$bloque$;

-- ---------------------------------------------------------------------------
-- 2. Piezas internas
-- ---------------------------------------------------------------------------

-- Un entero entre 0 y p_n - 1, todos igual de probables. Se descarta la cola que no llena una vuelta
-- entera: sin eso los primeros numeros saldrian un poco mas.
create function public.club_azar(p_n integer)
returns integer
language plpgsql
volatile
set search_path to 'public'
as $function$
declare
  v bigint;
begin
  if p_n is null or p_n < 1 then raise exception 'azar_invalido'; end if;
  loop
    v := ('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint & 4294967295;
    exit when v < (4294967296 / p_n) * p_n;
  end loop;
  return (v % p_n)::integer;
end;
$function$;

-- Sin letras ni numeros que se confundan al leerlos en voz alta (O/0, I/1, S/5, B/8, Z/2).
create function public.club_letras(p_largo integer)
returns text
language plpgsql
volatile
set search_path to 'public'
as $function$
declare
  v_abc constant text := 'ACDEFGHJKLMNPQRTUVWXY34679';
  v text := '';
begin
  for i in 1..p_largo loop
    v := v || substr(v_abc, public.club_azar(length(v_abc)) + 1, 1);
  end loop;
  return v;
end;
$function$;

create function public.club_hoy()
returns date
language sql
stable
set search_path to 'public'
as $function$
  select (now() at time zone 'Europe/Madrid')::date;
$function$;

create function public.club_mes_desde()
returns timestamptz
language sql
stable
set search_path to 'public'
as $function$
  select date_trunc('month', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid';
$function$;

-- El club de un negocio, si lo tiene encendido y su cuenta esta en regla.
create function public.club_vivo(p_negocio_id text)
returns public.club_ajustes
language sql
stable
set search_path to 'public'
as $function$
  select a from public.club_ajustes a
   where a.negocio_id = p_negocio_id and a.activo and public.negocio_con_acceso(a.negocio_id);
$function$;

-- La unica puerta del saldo. Con p_ref, el mismo movimiento no se apunta dos veces: repetir la llamada
-- es inofensivo. Devuelve el saldo que queda, o null si no llegaba.
create function public.club_mover(p_socio_id uuid, p_fichas integer, p_motivo text, p_ref text default null, p_nota text default null)
returns integer
language plpgsql
set search_path to 'public'
as $function$
declare
  v_neg text;
  v_saldo integer;
  v_fichas integer := p_fichas;
  v_id bigint;
begin
  select negocio_id, saldo into v_neg, v_saldo from public.club_socios where id = p_socio_id for update;
  if not found then return null; end if;
  if coalesce(v_fichas, 0) = 0 then return v_saldo; end if;

  -- Al deshacer un cobro se quita lo que quede: quien ya las gasto no se queda en numeros rojos.
  if p_motivo in ('anulacion', 'caducidad') and v_saldo + v_fichas < 0 then
    v_fichas := -v_saldo;
    if v_fichas = 0 then return v_saldo; end if;
  end if;
  if v_saldo + v_fichas < 0 then return null; end if;

  insert into public.club_movimientos (negocio_id, socio_id, fichas, motivo, ref, nota, autor)
  values (v_neg, p_socio_id, v_fichas, p_motivo, p_ref, left(p_nota, 160), (select auth.uid()))
  on conflict (socio_id, motivo, ref) where ref is not null do nothing
  returning id into v_id;
  if v_id is null then return v_saldo; end if;

  update public.club_socios set saldo = saldo + v_fichas where id = p_socio_id returning saldo into v_saldo;
  return v_saldo;
end;
$function$;
comment on function public.club_mover(uuid, integer, text, text, text) is
  'La unica que cambia un saldo de fichas. Nadie mas escribe en club_socios.saldo ni en club_movimientos.';

create function public.club_asegurar_socio(p_negocio_id text, p_cliente_id uuid)
returns uuid
language plpgsql
set search_path to 'public'
as $function$
declare
  v_id uuid;
  v_nacimiento date;
  v_mayor boolean;
begin
  select s.id into v_id from public.club_socios s where s.negocio_id = p_negocio_id and s.cliente_id = p_cliente_id;
  if v_id is not null then return v_id; end if;

  select c.fecha_nacimiento into v_nacimiento
    from public.clientes c where c.id = p_cliente_id and c.negocio_id = p_negocio_id;
  if not found then return null; end if;
  -- La fecha de la ficha solo sirve para decir que no. El si lo da quien atiende, que tiene a la persona
  -- delante: un cumpleanos sin ano se guarda como 1900 y no demuestra nada.
  if v_nacimiento > current_date - interval '18 years' then v_mayor := false; end if;

  for i in 1..8 loop
    begin
      insert into public.club_socios (negocio_id, cliente_id, codigo, mayor_edad)
      values (p_negocio_id, p_cliente_id, public.club_letras(5), v_mayor)
      on conflict (negocio_id, cliente_id) do nothing
      returning id into v_id;
      if v_id is null then
        select s.id into v_id from public.club_socios s where s.negocio_id = p_negocio_id and s.cliente_id = p_cliente_id;
      end if;
      return v_id;
    exception when unique_violation then
      -- Le ha tocado el codigo de otra persona: se prueba con otro.
      null;
    end;
  end loop;
  raise exception 'club_sin_codigo';
end;
$function$;

-- Cuantas unidades de un premio se han dado este mes, por el camino que sea, y cuantas ha canjeado ya esta persona. Lo que
-- le ha tocado en un sobre gasta del tope del mes, que es lo que le cuesta al negocio, pero no le quita sus canjes.
create function public.club_premio_uso(p_premio_id uuid, p_socio_id uuid)
returns table(dados integer, mios integer)
language sql
stable
set search_path to 'public'
as $function$
  select count(*)::int, (count(*) filter (where v.socio_id = p_socio_id and v.origen = 'mostrador'))::int
    from public.club_vales v
   where v.premio_id = p_premio_id and v.estado <> 'anulado' and v.creado_en >= public.club_mes_desde();
$function$;

-- Lo que descuenta un vale en la caja. Un premio que se da en mano (una bebida) no descuenta nada.
create function public.club_valor(p_tipo text, p_servicio_id uuid, p_importe_cents integer)
returns integer
language sql
stable
set search_path to 'public'
as $function$
  select case p_tipo
    when 'descuento' then coalesce(p_importe_cents, 0)
    -- Lo que cuesta hoy. Si el servicio ya no existe, lo que costaba al cogerlo.
    when 'servicio' then coalesce((select round(s.precio * 100)::int from public.servicios s where s.id = p_servicio_id), p_importe_cents, 0)
    else 0 end;
$function$;

create function public.club_crear_vale(p_socio_id uuid, p_premio_id uuid, p_fichas integer, p_origen text, p_clave text default null)
returns uuid
language plpgsql
set search_path to 'public'
as $function$
declare
  v_p public.club_premios%rowtype;
  v_dias smallint;
  v_id uuid;
begin
  select * into v_p from public.club_premios where id = p_premio_id;
  if not found then return null; end if;
  select a.vale_dias into v_dias from public.club_ajustes a where a.negocio_id = v_p.negocio_id;
  for i in 1..8 loop
    begin
      insert into public.club_vales (negocio_id, socio_id, premio_id, nombre, tipo, servicio_id, producto_id, importe_cents,
                                     coste_cents, fichas, origen, codigo, clave, caduca_en)
      values (v_p.negocio_id, p_socio_id, v_p.id, v_p.nombre, v_p.tipo, v_p.servicio_id, v_p.producto_id,
              case when v_p.tipo = 'servicio' then public.club_valor('servicio', v_p.servicio_id, null) else v_p.importe_cents end,
              v_p.coste_cents, p_fichas, p_origen, public.club_letras(4), p_clave,
              -- Hasta el final del dia, en hora de aqui: un vale no caduca a media tarde.
              ((public.club_hoy() + coalesce(v_dias, 30) + 1)::timestamp at time zone 'Europe/Madrid') - interval '1 second')
      returning id into v_id;
      return v_id;
    exception when unique_violation then
      if p_clave is not null and exists (select 1 from public.club_vales v where v.socio_id = p_socio_id and v.clave = p_clave) then
        raise;
      end if;
    end;
  end loop;
  raise exception 'club_sin_codigo';
end;
$function$;

-- ---------------------------------------------------------------------------
-- 3. Las fichas nacen de un cobro
-- ---------------------------------------------------------------------------

create function public.club_apuntar_cobro(p_cobro_id uuid)
returns void
language plpgsql
set search_path to 'public'
as $function$
declare
  v_c public.cobros%rowtype;
  v_a public.club_ajustes%rowtype;
  v_socio uuid;
  v_servicios bigint;
  v_productos bigint;
  v_base bigint;
  v_neto numeric;
  v_inv public.club_invitaciones%rowtype;
  v_casa boolean;
  m record;
begin
  select * into v_c from public.cobros where id = p_cobro_id;
  if not found or v_c.estado <> 'completado' or v_c.cliente_id is null then return; end if;
  v_a := public.club_vivo(v_c.negocio_id);
  if v_a.negocio_id is null then return; end if;

  v_socio := public.club_asegurar_socio(v_c.negocio_id, v_c.cliente_id);
  if v_socio is null then return; end if;

  select coalesce(sum(l.precio_cents::bigint * l.cantidad) filter (where l.tipo <> 'producto'), 0),
         coalesce(sum(l.precio_cents::bigint * l.cantidad) filter (where l.tipo = 'producto'), 0)
    into v_servicios, v_productos
    from public.cobro_lineas l where l.cobro_id = p_cobro_id;

  -- Un vale de un servicio paga ese servicio: lo que ha quitado no se reparte con los productos del mismo ticket. Con una
  -- señal ya pagada quita menos de lo que vale.
  select greatest(0, v_servicios - least(v_c.descuento_cents, coalesce(sum(public.club_valor(v.tipo, v.servicio_id, v.importe_cents)), 0)))
    into v_servicios from public.club_vales v where v.cobro_id = p_cobro_id and v.tipo = 'servicio';
  -- Cuenta lo pagado, sin propina: lo que quita un descuento o un vale no da fichas.
  v_base := greatest(1, v_servicios + v_productos);
  v_neto := least(v_base, greatest(0, v_c.total_cents - v_c.propina_cents));
  -- Comprar una tarjeta regalo tampoco: las gana quien la gasta, y si no saldrian dos veces.
  select greatest(0, v_servicios - coalesce(sum(t.importe_cents), 0)) into v_servicios
    from public.tarjetas_regalo_movimientos t where t.cobro_id = p_cobro_id and t.importe_cents > 0;

  -- Primero se multiplica y luego se divide: al reves, un tercio exacto se queda una ficha corto.
  perform public.club_mover(v_socio, floor(v_servicios * v_neto * v_a.por_euro / (v_base * 100))::int, 'cobro', p_cobro_id::text);
  perform public.club_mover(v_socio, floor(v_productos * v_neto * v_a.por_euro_tienda / (v_base * 100))::int, 'tienda', p_cobro_id::text);

  -- Lo que no se pudo quitar de un cobro anulado, porque ya estaba gastado, se quita de este: anular y volver a
  -- cobrar (se equivocaron de forma de pago) deja a la persona igual que si se hubiera cobrado bien a la primera.
  for m in
    with suyos as materialized (
      select left(mv.ref, 36) as cobro, sum(mv.fichas)::int as fichas
        from public.club_movimientos mv
       where mv.socio_id = v_socio and mv.motivo in ('cobro', 'tienda', 'anulacion')
       group by 1 having sum(mv.fichas) > 0)
    select s.cobro, s.fichas from suyos s join public.cobros c on c.id = s.cobro::uuid and c.estado <> 'completado'
  loop
    perform public.club_mover(v_socio, -m.fichas, 'anulacion', m.cobro || ':' || p_cobro_id);
  end loop;

  -- Quien reservo por su cuenta en vez de escribir. Una vez por visita: una cadena se cobra cita a cita.
  if v_c.cita_id is not null and exists (
       select 1 from public.citas ci where ci.id = v_c.cita_id and ci.canal = 'web') then
    perform public.club_mover(v_socio, v_a.por_reservar, 'reserva', coalesce(v_c.grupo_id, v_c.cita_id)::text);
  end if;

  -- El amigo ha pagado su primera visita: ahora, y no antes, cobran los dos.
  select * into v_inv from public.club_invitaciones i
   where i.negocio_id = v_c.negocio_id and i.cliente_id = v_c.cliente_id and i.pagada_en is null for update;
  if found and v_servicios * v_neto > 0 then
    update public.club_invitaciones set pagada_en = now() where id = v_inv.id;
    perform public.club_mover(v_inv.socio_id, v_a.por_amigo, 'amigo', v_inv.id::text);
    perform public.club_mover(v_socio, v_a.amigo_nuevo, 'amigo_nuevo', v_inv.id::text);
  end if;

  -- Un sobre por persona y dia: ni una visita de tres servicios, que se cobra en tres veces, ni un cobro anulado y
  -- vuelto a hacer dan otro. Los de la casa lo reciben aunque los sobres esten apagados: es como se prueban.
  select s.de_la_casa into v_casa from public.club_socios s where s.id = v_socio;
  if (v_a.sobres or v_casa) and v_servicios * v_neto > 0
     and exists (select 1 from public.club_cartas_en_juego(v_c.negocio_id, true))
     and not exists (
       select 1 from public.club_sobres o
        where o.socio_id = v_socio
          and (o.creado_en at time zone 'Europe/Madrid')::date = (v_c.cobrado_at at time zone 'Europe/Madrid')::date) then
    insert into public.club_sobres (negocio_id, socio_id, cobro_id, creado_en, caduca_en)
    values (v_c.negocio_id, v_socio, p_cobro_id, v_c.cobrado_at, now() + make_interval(days => v_a.sobre_dias))
    on conflict (cobro_id) where cobro_id is not null do nothing;
  end if;

  update public.club_socios set ultima_visita = greatest(ultima_visita, v_c.cobrado_at) where id = v_socio;
end;
$function$;

-- El cobro se ha anulado o devuelto: lo que dio se quita, y el vale que se uso en el vuelve a valer. Las de reservar
-- y las del amigo se quedan: son de la visita, y si se vuelve a cobrar no se dan otra vez.
create function public.club_deshacer_cobro(p_cobro_id uuid)
returns void
language plpgsql
set search_path to 'public'
as $function$
declare
  m record;
begin
  for m in
    select mv.socio_id, sum(mv.fichas)::int as fichas
      from public.club_movimientos mv
     where mv.ref = p_cobro_id::text and mv.motivo in ('cobro', 'tienda')
     group by mv.socio_id
  loop
    perform public.club_mover(m.socio_id, -m.fichas, 'anulacion', p_cobro_id::text);
  end loop;

  delete from public.club_sobres where cobro_id = p_cobro_id and abierto_en is null;

  -- Si el vale era de algo de la estanteria, tambien vuelve a la estanteria: al darlo otra vez saldra otra vez.
  for m in select v.id from public.club_vales v where v.cobro_id = p_cobro_id and v.estado = 'usado' and v.tipo = 'producto' loop
    perform public.stock_devolver(m.id, 'vale', 'Vale del club devuelto');
  end loop;
  update public.club_vales
     set estado = 'pendiente', usado_en = null, usado_por = null, cobro_id = null,
         caduca_en = greatest(caduca_en, now() + interval '7 days')
   where cobro_id = p_cobro_id and estado = 'usado';
end;
$function$;

create function public.club_cobro_trigger()
returns trigger
language plpgsql
security definer
set search_path to 'public'
set lock_timeout to '2s'
as $function$
begin
  -- Pase lo que pase aqui, el cobro se guarda. Tampoco se espera a nadie mas de dos segundos: si el servidor corta
  -- la sentencia por larga, eso no se puede atrapar y se perderia el cobro. Lo que falte lo pone club_diario().
  begin
    if new.estado = 'completado' then
      perform public.club_apuntar_cobro(new.id);
    elsif tg_op = 'UPDATE' then
      perform public.club_deshacer_cobro(new.id);
    end if;
  exception when others then
    raise warning 'club: el cobro % se ha guardado sin sus fichas (%)', new.id, sqlerrm;
  end;
  return null;
end;
$function$;

-- Aplazado al final de la transaccion: las lineas del cobro se escriben despues que el cobro.
create constraint trigger club_cobro
  after insert or update of estado on public.cobros
  deferrable initially deferred
  for each row execute function public.club_cobro_trigger();

-- ---------------------------------------------------------------------------
-- 4. La mesa
-- ---------------------------------------------------------------------------

create function public.club_ruleta_paga(p_casilla text, p_numero integer)
returns integer
language sql
immutable
set search_path to 'public'
as $function$
  select case
    when p_casilla ~ '^N[0-9]{1,2}$' then case when substr(p_casilla, 2)::int = p_numero then 36 else 0 end
    when p_numero = 0 then 0
    when p_casilla ~ '^D[1-3]$' then case when ceil(p_numero / 12.0) = substr(p_casilla, 2)::int then 3 else 0 end
    when p_casilla ~ '^C[1-3]$' then case when (p_numero - 1) % 3 + 1 = substr(p_casilla, 2)::int then 3 else 0 end
    when p_casilla = 'rojo' then case when p_numero in (1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36) then 2 else 0 end
    when p_casilla = 'negro' then case when p_numero in (1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36) then 0 else 2 end
    when p_casilla = 'par' then case when p_numero % 2 = 0 then 2 else 0 end
    when p_casilla = 'impar' then case when p_numero % 2 = 1 then 2 else 0 end
    when p_casilla = 'bajo' then case when p_numero <= 18 then 2 else 0 end
    when p_casilla = 'alto' then case when p_numero >= 19 then 2 else 0 end
    else 0 end;
$function$;

create function public.club_casilla_vale(p_casilla text)
returns boolean
language sql
immutable
set search_path to 'public'
as $function$
  select p_casilla in ('rojo', 'negro', 'par', 'impar', 'bajo', 'alto')
      or p_casilla ~ '^[DC][1-3]$'
      or p_casilla ~ '^N([0-9]|[12][0-9]|3[0-6])$';
$function$;

-- Cuanto multiplica acertar en «mayor o menor». La casa se queda al menos un 4 % y el empate.
create function public.club_multiplicador(p_carta integer, p_dir text)
returns numeric
language sql
immutable
set search_path to 'public'
as $function$
  select case
    when p_dir = 'mayor' and p_carta < 13 then trunc(0.96 * 13 / (13 - p_carta), 2)
    when p_dir = 'menor' and p_carta > 1 then trunc(0.96 * 13 / (p_carta - 1), 2)
    else 0 end;
$function$;

-- Lo que esta persona lleva ganado hoy en la mesa. En una mano abierta, lo apostado ya esta fuera.
create function public.club_ganado_hoy(p_socio_id uuid)
returns integer
language sql
stable
set search_path to 'public'
as $function$
  select coalesce(sum(p.premio - p.apuesta), 0)::int
    from public.club_partidas p
   where p.socio_id = p_socio_id
     and p.creado_en >= (public.club_hoy()::timestamp at time zone 'Europe/Madrid');
$function$;

-- La persona que hay detras de una llave, si puede entrar.
create function public.club_socio_de(p_llave text)
returns public.club_socios
language sql
stable
set search_path to 'public'
as $function$
  select s from public.club_socios s
    join public.club_ajustes a on a.negocio_id = s.negocio_id
   where p_llave ~ '^[0-9a-f]{36}$' and s.llave = p_llave and not s.bloqueado
     and a.activo and (a.abierto or s.de_la_casa)
     and public.negocio_con_acceso(a.negocio_id);
$function$;

-- Por que no puede jugar. Null: puede.
create function public.club_sin_mesa(p_socio public.club_socios, p_a public.club_ajustes)
returns text
language sql
stable
set search_path to 'public'
as $function$
  select case
    when p_socio.mayor_edad is false then 'menor'
    when not (p_socio.de_la_casa or (p_a.mesa and cardinality(p_a.juegos) > 0)) then 'cerrada'
    when p_socio.mayor_edad is null then 'sin_confirmar'
    else null end;
$function$;

-- A que puede jugar. Los de la casa, a todo: asi se prueba antes de abrirlo.
create function public.club_juegos(p_socio public.club_socios, p_a public.club_ajustes)
returns text[]
language sql
stable
set search_path to 'public'
as $function$
  select case when p_socio.de_la_casa then array['ruleta', 'cartas'] else p_a.juegos end;
$function$;

-- ---------------------------------------------------------------------------
-- 5. Lo que ve la persona
-- ---------------------------------------------------------------------------

-- El mostrador. Con persona, dice ademas cuantos lleva este mes.
create function public.club_mostrador(p_negocio_id text, p_socio_id uuid default null)
returns jsonb
language sql
stable
set search_path to 'public'
as $function$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'nombre', p.nombre, 'detalle', p.detalle, 'tipo', p.tipo, 'fichas', p.fichas,
           'por_persona', p.por_persona, 'al_mes', p.al_mes,
           'quedan', case when p.al_mes is null then null else greatest(0, p.al_mes - u.dados) end,
           'llevas', u.mios) order by p.orden, p.fichas), '[]'::jsonb)
    from public.club_premios p
   cross join lateral public.club_premio_uso(p.id, p_socio_id) u
   where p.negocio_id = p_negocio_id and p.activo;
$function$;

create function public.club_como_se_gana(p_a public.club_ajustes)
returns jsonb
language sql
stable
set search_path to 'public'
as $function$
  select jsonb_build_object(
    'por_euro', p_a.por_euro, 'por_euro_tienda', p_a.por_euro_tienda, 'por_reservar', p_a.por_reservar,
    'bienvenida', p_a.bienvenida, 'por_amigo', p_a.por_amigo, 'amigo_nuevo', p_a.amigo_nuevo,
    'caduca_meses', p_a.caduca_meses, 'vale_dias', p_a.vale_dias, 'sobres', p_a.sobres);
$function$;

-- La pagina del club sale en el menu de la web del negocio cuando la ha abierto a todo el mundo.
create or replace function public.paginas_negocio(p_negocio_id text)
returns jsonb
language sql
stable
set search_path to 'public'
as $function$
  select jsonb_build_object(
    'inicio', exists (select 1 from public.negocio_web w where w.negocio_id = p_negocio_id and w.activa),
    'reservar', exists (select 1 from public.servicios s where s.negocio_id = p_negocio_id and s.activo and s.reservable_online),
    'domicilio', case when exists (select 1 from public.red_certificadores r where r.negocio_id = p_negocio_id and r.activa)
                   then exists (select 1 from public.red_a_la_vista(p_negocio_id, 1)) else false end,
    'club', exists (select 1 from public.club_ajustes a where a.negocio_id = p_negocio_id and a.activo and a.abierto),
    'tienda', null);
$function$;

-- Para quien llega sin enlace: que es, que se gana y que hay en el mostrador. De la mesa no se dice nada:
-- quien mira puede ser menor.
create function public.club_publico(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $function$
  select public.marca_negocio(np.negocio_id) || jsonb_build_object(
           'abierto', a.abierto, 'gana', public.club_como_se_gana(a),
           'premios', case when a.abierto then public.club_mostrador(a.negocio_id) else '[]'::jsonb end)
    from public.negocio_portal np
    join public.club_ajustes a on a.negocio_id = np.negocio_id
   where np.slug = lower(btrim(p_slug)) and np.portal_activo and a.activo and public.negocio_con_acceso(a.negocio_id);
$function$;

create function public.club_estado(p_socio_id uuid)
returns jsonb
language plpgsql
stable
set search_path to 'public'
as $function$
declare
  v_s public.club_socios%rowtype;
  v_a public.club_ajustes%rowtype;
  v_m public.club_manos%rowtype;
  v_sin_mesa text;
  v_r jsonb;
begin
  select * into v_s from public.club_socios where id = p_socio_id;
  select * into v_a from public.club_ajustes where negocio_id = v_s.negocio_id;
  select * into v_m from public.club_manos where socio_id = p_socio_id;
  v_sin_mesa := public.club_sin_mesa(v_s, v_a);

  select jsonb_build_object(
    'negocio', public.marca_negocio(v_s.negocio_id),
    'persona', (select split_part(btrim(c.nombre), ' ', 1) from public.clientes c where c.id = v_s.cliente_id),
    'codigo', v_s.codigo,
    'saldo', v_s.saldo,
    'abierto', v_a.abierto,
    'caducan', case when v_s.saldo > 0 then v_s.ultima_visita + make_interval(months => v_a.caduca_meses) end,
    'gana', public.club_como_se_gana(v_a),
    'premios', public.club_mostrador(v_s.negocio_id, v_s.id),
    'vales', coalesce((
      select jsonb_agg(jsonb_build_object('id', v.id, 'nombre', v.nombre, 'codigo', v.codigo, 'tipo', v.tipo,
                                          'origen', v.origen, 'caduca', v.caduca_en) order by v.creado_en desc)
        from public.club_vales v where v.socio_id = v_s.id and v.estado = 'pendiente' and v.caduca_en > now()), '[]'::jsonb),
    'sobres', case when not (v_a.sobres or v_s.de_la_casa) then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'caduca', o.caduca_en) order by o.caduca_en)
        from public.club_sobres o where o.socio_id = v_s.id and o.abierto_en is null and o.caduca_en > now()), '[]'::jsonb) end,
    'coleccion', public.club_coleccion(v_s.id),
    'movimientos', coalesce((
      select jsonb_agg(x.j order by x.id desc) from (
        select m.id, jsonb_build_object('fichas', m.fichas, 'motivo', m.motivo, 'cuando', m.creado_en,
                                        'nota', case when m.motivo in ('canje', 'canje_devuelto', 'ajuste', 'codigo') then m.nota end) as j
          from public.club_movimientos m where m.socio_id = v_s.id order by m.id desc limit 30) x), '[]'::jsonb),
    'mesa', case when v_sin_mesa is null then jsonb_build_object(
        'juegos', to_jsonb(public.club_juegos(v_s, v_a)),
        'tope_tirada', v_a.tope_tirada, 'tope_numero', v_a.tope_numero, 'tope_dia', v_a.tope_dia,
        'ganado_hoy', public.club_ganado_hoy(v_s.id), 'en_pruebas', not v_a.mesa,
        'ultimos', coalesce((select jsonb_agg(u.n) from (
            select (p.detalle->>'numero')::int as n from public.club_partidas p
             where p.negocio_id = v_s.negocio_id and p.juego = 'ruleta' order by p.id desc limit 11) u), '[]'::jsonb),
        'carta', v_m.carta, 'bote', case when v_m.partida_id is not null then v_m.bote end,
        'racha', case when v_m.partida_id is not null then v_m.racha else 0 end,
        'inicial', (select p.apuesta from public.club_partidas p where p.id = v_m.partida_id)
      ) end,
    -- Solo se explica por que no hay mesa cuando la persona puede hacer algo: que se lo confirmen.
    'sin_mesa', case when v_sin_mesa = 'sin_confirmar' then v_sin_mesa end
  ) into v_r;
  return v_r;
end;
$function$;

-- Cuantas cartas de la coleccion tiene. Null si el negocio no ha hecho ninguna.
create function public.club_coleccion(p_socio_id uuid)
returns jsonb
language sql
stable
set search_path to 'public'
as $function$
  select case when count(*) = 0 then null else jsonb_build_object(
           'cartas', jsonb_agg(jsonb_build_object('id', k.id, 'nombre', k.nombre, 'detalle', k.detalle, 'imagen', k.imagen_url,
                                                  'tengo', exists (
             select 1 from public.club_sobres o cross join lateral jsonb_array_elements(o.cartas) j
              where o.socio_id = s.id and o.abierto_en is not null and not o.gastado and j->>'id' = k.id::text))
                       order by k.orden, k.nombre),
           'premio', (select p.nombre from public.club_ajustes a join public.club_premios p on p.id = a.coleccion_premio_id
                       where a.negocio_id = s.negocio_id)) end
    from public.club_socios s
    join public.club_cartas k on k.negocio_id = s.negocio_id and k.tipo = 'coleccion' and k.activo
   where s.id = p_socio_id
   group by s.id;
$function$;

create function public.club_entrar(p_llave text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_s public.club_socios%rowtype;
  v_a public.club_ajustes%rowtype;
  v_tel text;
  v_nuevas integer := 0;
begin
  if not public.rate_limit_ok('club_entrar', public.request_ip(), 60, interval '1 minute') then
    return jsonb_build_object('error', 'limite');
  end if;
  v_s := public.club_socio_de(p_llave);
  if v_s.id is null then return jsonb_build_object('error', 'llave'); end if;

  if v_s.entro_en is null then
    select * into v_a from public.club_ajustes where negocio_id = v_s.negocio_id;
    select public.normalizar_telefono(c.telefono) into v_tel from public.clientes c where c.id = v_s.cliente_id;
    update public.club_socios set entro_en = now() where id = v_s.id and entro_en is null;
    -- La bienvenida es una por telefono: dos fichas de la misma persona no la cobran dos veces.
    if found and not exists (
      select 1 from public.club_movimientos m
        join public.club_socios s on s.id = m.socio_id
        join public.clientes c on c.id = s.cliente_id
       where m.negocio_id = v_s.negocio_id and m.motivo = 'bienvenida' and v_tel is not null
         and public.normalizar_telefono(c.telefono) = v_tel) then
      perform public.club_mover(v_s.id, v_a.bienvenida, 'bienvenida', 'alta');
      v_nuevas := v_a.bienvenida;
    end if;
  end if;

  return public.club_estado(v_s.id) || jsonb_build_object('bienvenida', v_nuevas);
end;
$function$;

create function public.club_girar(p_llave text, p_apuestas jsonb, p_clave text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_s public.club_socios%rowtype;
  v_a public.club_ajustes%rowtype;
  v_previa public.club_partidas%rowtype;
  v_total integer := 0;
  v_premio integer := 0;
  v_numero integer;
  v_id bigint;
  v_saldo integer;
  k text;
  v integer;
begin
  perform public.exige_peticion_limpia();
  v_s := public.club_socio_de(p_llave);
  if v_s.id is null then return jsonb_build_object('error', 'llave'); end if;
  select * into v_a from public.club_ajustes where negocio_id = v_s.negocio_id;
  if public.club_sin_mesa(v_s, v_a) is not null or not ('ruleta' = any (public.club_juegos(v_s, v_a))) then
    return jsonb_build_object('error', 'sin_mesa');
  end if;
  if coalesce(p_clave, '') !~ '^[A-Za-z0-9_-]{8,60}$' then return jsonb_build_object('error', 'clave'); end if;

  -- Una persona, una jugada a la vez.
  select * into v_s from public.club_socios where id = v_s.id for update;

  -- La misma jugada otra vez (se corto la red): se devuelve lo que salio, no se vuelve a tirar.
  select * into v_previa from public.club_partidas where socio_id = v_s.id and clave = p_clave;
  if found then
    return jsonb_build_object('numero', (v_previa.detalle->>'numero')::int, 'apuesta', v_previa.apuesta,
                              'premio', v_previa.premio, 'saldo', v_s.saldo, 'ganado_hoy', public.club_ganado_hoy(v_s.id));
  end if;

  if jsonb_typeof(p_apuestas) is distinct from 'object' or (select count(*) from jsonb_object_keys(p_apuestas)) not between 1 and 49 then
    return jsonb_build_object('error', 'apuesta');
  end if;
  for k in select jsonb_object_keys(p_apuestas) loop
    if not public.club_casilla_vale(k) or coalesce(p_apuestas->>k, '') !~ '^[0-9]{1,4}$' then
      return jsonb_build_object('error', 'apuesta');
    end if;
    v := (p_apuestas->>k)::int;
    if v < 5 or v % 5 <> 0 then return jsonb_build_object('error', 'apuesta'); end if;
    if left(k, 1) = 'N' and v > v_a.tope_numero then return jsonb_build_object('error', 'tope_numero'); end if;
    v_total := v_total + v;
  end loop;
  if v_total > v_a.tope_tirada then return jsonb_build_object('error', 'tope_tirada'); end if;
  if v_total > v_s.saldo then return jsonb_build_object('error', 'saldo', 'saldo', v_s.saldo); end if;
  if public.club_ganado_hoy(v_s.id) >= v_a.tope_dia then return jsonb_build_object('error', 'tope_dia'); end if;

  v_numero := public.club_azar(37);
  for k in select jsonb_object_keys(p_apuestas) loop
    v_premio := v_premio + (p_apuestas->>k)::int * public.club_ruleta_paga(k, v_numero);
  end loop;

  insert into public.club_partidas (negocio_id, socio_id, juego, apuesta, premio, detalle, clave)
  values (v_s.negocio_id, v_s.id, 'ruleta', v_total, v_premio,
          jsonb_build_object('numero', v_numero, 'apuestas', p_apuestas), p_clave)
  returning id into v_id;
  v_saldo := public.club_mover(v_s.id, v_premio - v_total, 'mesa', v_id::text);

  return jsonb_build_object('numero', v_numero, 'apuesta', v_total, 'premio', v_premio, 'saldo', v_saldo,
                            'ganado_hoy', public.club_ganado_hoy(v_s.id));
end;
$function$;

-- «Mayor o menor». p_accion: mayor, menor o plantar. La carta de la mesa esta siempre a la vista antes de
-- apostar; la siguiente la saca el servidor. Cinco seguidas, o llegar al tope del dia, cobran solas.
-- p_carta y p_bote son lo que hay en la pantalla. Con el club abierto en dos moviles puede no ser ya lo que hay en la mesa:
-- entonces no se juega, y se contesta con lo que hay de verdad.
create function public.club_jugar_carta(p_llave text, p_accion text, p_apuesta integer, p_clave text,
  p_carta integer default null, p_bote integer default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_s public.club_socios%rowtype;
  v_a public.club_ajustes%rowtype;
  v_m public.club_manos%rowtype;
  v_carta integer;
  v_bien boolean;
  v_saldo integer;
  v_cobra boolean := false;
  v_r jsonb;
begin
  perform public.exige_peticion_limpia();
  v_s := public.club_socio_de(p_llave);
  if v_s.id is null then return jsonb_build_object('error', 'llave'); end if;
  select * into v_a from public.club_ajustes where negocio_id = v_s.negocio_id;
  if public.club_sin_mesa(v_s, v_a) is not null or not ('cartas' = any (public.club_juegos(v_s, v_a))) then
    return jsonb_build_object('error', 'sin_mesa');
  end if;
  if coalesce(p_clave, '') !~ '^[A-Za-z0-9_-]{8,60}$' then return jsonb_build_object('error', 'clave'); end if;
  if coalesce(p_accion, '') not in ('ver', 'mayor', 'menor', 'plantar') then return jsonb_build_object('error', 'accion'); end if;

  select * into v_s from public.club_socios where id = v_s.id for update;
  v_saldo := v_s.saldo;

  select * into v_m from public.club_manos where socio_id = v_s.id;
  if not found then
    -- La primera carta es de las del medio: empezar con un as o un rey no deja elegir.
    insert into public.club_manos (socio_id, carta) values (v_s.id, 3 + public.club_azar(9)) returning * into v_m;
  end if;
  if p_accion = 'ver' then
    return jsonb_build_object('carta', v_m.carta, 'bote', case when v_m.partida_id is not null then v_m.bote end,
                              'racha', v_m.racha, 'saldo', v_saldo);
  end if;
  if v_m.ultima_clave = p_clave then return v_m.ultima || jsonb_build_object('saldo', v_saldo); end if;
  if p_carta is not null and (p_carta <> v_m.carta or coalesce(p_bote, 0) <> v_m.bote) then
    return jsonb_build_object('error', 'cambio', 'carta', v_m.carta, 'bote', case when v_m.partida_id is not null then v_m.bote end,
                              'racha', v_m.racha, 'saldo', v_saldo);
  end if;

  if p_accion = 'plantar' then
    if v_m.partida_id is null or v_m.racha = 0 then return jsonb_build_object('error', 'nada_que_cobrar'); end if;
    v_cobra := true;
    v_r := jsonb_build_object('antes', v_m.carta, 'carta', v_m.carta);
  else
    if public.club_multiplicador(v_m.carta, p_accion) = 0 then return jsonb_build_object('error', 'imposible'); end if;

    if v_m.partida_id is null then
      if coalesce(p_apuesta, 0) < 5 or p_apuesta % 5 <> 0 then return jsonb_build_object('error', 'apuesta'); end if;
      if p_apuesta > v_a.tope_tirada then return jsonb_build_object('error', 'tope_tirada'); end if;
      if p_apuesta > v_s.saldo then return jsonb_build_object('error', 'saldo', 'saldo', v_s.saldo); end if;
      if public.club_ganado_hoy(v_s.id) >= v_a.tope_dia then return jsonb_build_object('error', 'tope_dia'); end if;
      insert into public.club_partidas (negocio_id, socio_id, juego, apuesta, abierta, clave)
      values (v_s.negocio_id, v_s.id, 'cartas', p_apuesta, true, p_clave)
      returning id into v_m.partida_id;
      v_saldo := public.club_mover(v_s.id, -p_apuesta, 'cartas', 'entra-' || v_m.partida_id);
      v_m.bote := p_apuesta;
      v_m.racha := 0;
    end if;

    v_carta := 1 + public.club_azar(13);
    v_bien := case p_accion when 'mayor' then v_carta > v_m.carta else v_carta < v_m.carta end;
    v_r := jsonb_build_object('antes', v_m.carta, 'carta', v_carta, 'bien', v_bien, 'empate', v_carta = v_m.carta);
    update public.club_partidas
       set detalle = jsonb_set(detalle, '{jugadas}', coalesce(detalle->'jugadas', '[]'::jsonb)
                     || jsonb_build_array(jsonb_build_object('de', v_m.carta, 'a', v_carta, 'dijo', p_accion)))
     where id = v_m.partida_id;

    if v_bien then
      v_m.bote := least(floor(v_m.bote * public.club_multiplicador(v_m.carta, p_accion))::int, v_a.tope_dia);
      v_m.racha := v_m.racha + 1;
      v_cobra := v_m.racha >= 5 or v_m.bote >= v_a.tope_dia;
    else
      update public.club_partidas set abierta = false, premio = 0 where id = v_m.partida_id;
      v_r := v_r || jsonb_build_object('pierde', v_m.bote);
      v_m.partida_id := null; v_m.bote := 0; v_m.racha := 0;
    end if;
    v_m.carta := v_carta;
  end if;

  if v_cobra then
    update public.club_partidas set abierta = false, premio = v_m.bote where id = v_m.partida_id;
    v_saldo := public.club_mover(v_s.id, v_m.bote, 'cartas', 'sale-' || v_m.partida_id);
    v_r := v_r || jsonb_build_object('cobra', v_m.bote, 'aciertos', v_m.racha);
    v_m.partida_id := null; v_m.bote := 0; v_m.racha := 0;
  end if;

  v_r := v_r || jsonb_build_object('bote', case when v_m.partida_id is not null then v_m.bote end, 'racha', v_m.racha,
                                   'ganado_hoy', public.club_ganado_hoy(v_s.id));
  update public.club_manos
     set carta = v_m.carta, partida_id = v_m.partida_id, bote = v_m.bote, racha = v_m.racha,
         ultima_clave = p_clave, ultima = v_r
   where socio_id = v_s.id;
  return v_r || jsonb_build_object('saldo', v_saldo);
end;
$function$;

create function public.club_canjear(p_llave text, p_premio_id uuid, p_clave text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_s public.club_socios%rowtype;
  v_p public.club_premios%rowtype;
  v_v public.club_vales%rowtype;
  v_uso record;
  v_id uuid;
  v_saldo integer;
begin
  v_s := public.club_socio_de(p_llave);
  if v_s.id is null then return jsonb_build_object('error', 'llave'); end if;
  if coalesce(p_clave, '') !~ '^[A-Za-z0-9_-]{8,60}$' then return jsonb_build_object('error', 'clave'); end if;

  -- El premio se bloquea antes que nada: es lo que comparten todos, y su ultima unidad es de uno solo.
  select * into v_p from public.club_premios where id = p_premio_id and negocio_id = v_s.negocio_id for update;
  if not found or not v_p.activo then return jsonb_build_object('error', 'premio'); end if;
  select * into v_s from public.club_socios where id = v_s.id for update;

  select * into v_v from public.club_vales where socio_id = v_s.id and clave = p_clave;
  if not found then
    select * into v_uso from public.club_premio_uso(v_p.id, v_s.id);
    if v_uso.mios >= v_p.por_persona then return jsonb_build_object('error', 'por_persona'); end if;
    if v_p.al_mes is not null and v_uso.dados >= v_p.al_mes then return jsonb_build_object('error', 'agotado'); end if;
    if v_s.saldo < v_p.fichas then return jsonb_build_object('error', 'saldo', 'saldo', v_s.saldo); end if;

    v_id := public.club_crear_vale(v_s.id, v_p.id, v_p.fichas, 'mostrador', p_clave);
    v_saldo := public.club_mover(v_s.id, -v_p.fichas, 'canje', v_id::text, v_p.nombre);
    select * into v_v from public.club_vales where id = v_id;
  end if;

  return jsonb_build_object('vale', jsonb_build_object('id', v_v.id, 'nombre', v_v.nombre, 'codigo', v_v.codigo,
                                                       'tipo', v_v.tipo, 'origen', v_v.origen, 'caduca', v_v.caduca_en),
                            'saldo', coalesce(v_saldo, v_s.saldo),
                            'premios', public.club_mostrador(v_s.negocio_id, v_s.id));
end;
$function$;

create function public.club_usar_codigo(p_llave text, p_codigo text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_s public.club_socios%rowtype;
  v_k public.club_codigos%rowtype;
  v_saldo integer;
begin
  perform public.exige_peticion_limpia();
  v_s := public.club_socio_de(p_llave);
  if v_s.id is null then return jsonb_build_object('error', 'llave'); end if;
  -- Un codigo corto se puede adivinar probando: con diez intentos por hora, no.
  if not public.rate_limit_ok('club_codigo', v_s.id::text, 10, interval '1 hour') then
    return jsonb_build_object('error', 'limite');
  end if;

  select * into v_k from public.club_codigos k
   where k.negocio_id = v_s.negocio_id and k.codigo = upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g'))
   for update;
  if not found or v_k.desde > now() then return jsonb_build_object('error', 'codigo'); end if;
  if v_k.hasta < now() then return jsonb_build_object('error', 'caducado'); end if;
  if exists (select 1 from public.club_movimientos m where m.socio_id = v_s.id and m.motivo = 'codigo' and m.ref = v_k.id::text) then
    return jsonb_build_object('error', 'usado', 'fichas', v_k.fichas);
  end if;
  if v_k.max_usos is not null and (
       select count(*) from public.club_movimientos m
        where m.negocio_id = v_s.negocio_id and m.motivo = 'codigo' and m.ref = v_k.id::text) >= v_k.max_usos then
    return jsonb_build_object('error', 'agotado');
  end if;

  v_saldo := public.club_mover(v_s.id, v_k.fichas, 'codigo', v_k.id::text, v_k.codigo);
  return jsonb_build_object('fichas', v_k.fichas, 'saldo', v_saldo);
end;
$function$;

-- Un sobre tiene tres cartas y, como mucho, un premio. Un premio que ya ha dado todas sus unidades del mes
-- no entra en el sorteo: el peor mes se sabe antes de abrir.
create function public.club_abrir_sobre(p_llave text, p_sobre_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_s public.club_socios%rowtype;
  v_a public.club_ajustes%rowtype;
  v_o public.club_sobres%rowtype;
  v_k record;
  v_mano jsonb := '[]'::jsonb;
  v_premio boolean := false;
  v_total bigint;
  v_tira bigint;
  v_fichas integer := 0;
  v_nuevos uuid[] := '{}';
  v_ya uuid[] := '{}';
  v_vales jsonb := '[]'::jsonb;
  v_coleccion jsonb;
  v_completa boolean := false;
begin
  perform public.exige_peticion_limpia();
  v_s := public.club_socio_de(p_llave);
  if v_s.id is null then return jsonb_build_object('error', 'llave'); end if;
  select * into v_a from public.club_ajustes where negocio_id = v_s.negocio_id;
  if not (v_a.sobres or v_s.de_la_casa) then return jsonb_build_object('error', 'sobre'); end if;

  -- Un sobre a la vez en todo el negocio, y ningun canje a la vez: es lo que hace que el tope del mes sea un
  -- tope. Primero los premios y luego la persona, en el mismo orden que club_canjear.
  perform pg_advisory_xact_lock(hashtextextended('club_sobre:' || v_s.negocio_id, 0));
  perform 1 from public.club_premios p where p.negocio_id = v_s.negocio_id order by p.id for update;
  select * into v_s from public.club_socios where id = v_s.id for update;
  select * into v_o from public.club_sobres where id = p_sobre_id and socio_id = v_s.id for update;
  if not found or (v_o.abierto_en is null and v_o.caduca_en < now()) then return jsonb_build_object('error', 'sobre'); end if;
  if v_o.abierto_en is not null then
    return jsonb_build_object('cartas', v_o.cartas, 'vales', '[]'::jsonb, 'saldo', v_s.saldo, 'repetido', true);
  end if;

  for i in 1..3 loop
    -- Como mucho un premio por sobre. Si no queda ninguna otra carta, el sobre trae menos de tres: lo que ya ha
    -- salido es suyo y el sobre se gasta. Salir aqui con un error lo dejaria sin abrir y con su premio dado.
    select coalesce(sum(c.peso), 0) into v_total from public.club_cartas_en_juego(v_s.negocio_id, not v_premio, v_ya) c;
    exit when v_total = 0;
    v_tira := public.club_azar(v_total::int);
    for v_k in select c.* from public.club_cartas_en_juego(v_s.negocio_id, not v_premio, v_ya) c order by c.id loop
      v_tira := v_tira - v_k.peso;
      exit when v_tira < 0;
    end loop;
    v_ya := v_ya || v_k.id;
    if v_k.tipo = 'premio' then
      v_premio := true;
      v_nuevos := v_nuevos || public.club_crear_vale(v_s.id, v_k.premio_id, 0, 'sobre');
    elsif v_k.tipo = 'fichas' then
      v_fichas := v_fichas + v_k.fichas;
    end if;
    v_mano := v_mano || jsonb_build_array(jsonb_build_object('id', v_k.id, 'tipo', v_k.tipo, 'nombre', v_k.nombre,
                        'detalle', v_k.detalle, 'fichas', v_k.fichas, 'imagen', v_k.imagen_url));
  end loop;
  if cardinality(v_ya) = 0 then return jsonb_build_object('error', 'sin_cartas'); end if;

  update public.club_sobres set cartas = v_mano, abierto_en = now() where id = v_o.id;
  if v_fichas > 0 then perform public.club_mover(v_s.id, v_fichas, 'sobre', v_o.id::text); end if;

  -- ¿Ha completado la coleccion? Con un sobre se puede juntar lo que faltaba.
  if v_a.coleccion_premio_id is not null then
    v_coleccion := public.club_coleccion(v_s.id)->'cartas';
    if v_coleccion is not null and not exists (
         select 1 from jsonb_array_elements(v_coleccion) j where not (j->>'tengo')::boolean) then
      update public.club_sobres set gastado = true where socio_id = v_s.id and abierto_en is not null and not gastado;
      v_nuevos := v_nuevos || public.club_crear_vale(v_s.id, v_a.coleccion_premio_id, 0, 'coleccion');
      v_completa := true;
    end if;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'nombre', v.nombre, 'codigo', v.codigo, 'tipo', v.tipo,
                                               'origen', v.origen, 'caduca', v.caduca_en)), '[]'::jsonb)
    into v_vales from public.club_vales v where v.id = any (v_nuevos);
  select saldo into v_s.saldo from public.club_socios where id = v_s.id;
  return jsonb_build_object('cartas', v_mano, 'vales', v_vales, 'saldo', v_s.saldo, 'coleccion_completa', v_completa);
end;
$function$;

-- Las cartas que pueden salir ahora mismo: con peso, y sin pasar del tope del mes ni de la carta ni del premio.
-- p_ya son las que han salido ya en el sobre que se esta abriendo: tambien cuentan para el tope.
create function public.club_cartas_en_juego(p_negocio_id text, p_con_premios boolean, p_ya uuid[] default '{}')
returns setof public.club_cartas
language sql
stable
set search_path to 'public'
as $function$
  select c.*
    from public.club_cartas c
    left join public.club_premios p on p.id = c.premio_id
   where c.negocio_id = p_negocio_id and c.activo and c.peso > 0
     and (c.tipo <> 'premio' or (p_con_premios and p.activo
          and (p.al_mes is null or (select u.dados from public.club_premio_uso(p.id, null) u) < p.al_mes)))
     and (c.al_mes is null or (
           select count(*) from public.club_sobres o cross join lateral jsonb_array_elements(o.cartas) j
            where o.negocio_id = c.negocio_id and o.abierto_en >= public.club_mes_desde() and j->>'id' = c.id::text)
         + cardinality(array_positions(p_ya, c.id)) < c.al_mes);
$function$;

-- Quien ha reservado llegando por el enlace de un amigo. No da nada todavia: cuando pague su primera visita.
create function public.club_me_invita(p_slug text, p_cita_id uuid, p_telefono text, p_codigo text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_neg text;
  v_cliente uuid;
  v_tel text := public.normalizar_telefono(p_telefono);
  v_socio uuid;
begin
  if not public.rate_limit_ok('club_invita', public.request_ip(), 10, interval '1 hour') then
    return jsonb_build_object('error', 'limite');
  end if;
  select np.negocio_id into v_neg
    from public.negocio_portal np where np.slug = lower(btrim(p_slug)) and np.portal_activo;
  if v_neg is null or (public.club_vivo(v_neg)).negocio_id is null then return jsonb_build_object('error', 'club'); end if;

  select ci.cliente_id into v_cliente
    from public.citas ci join public.clientes cl on cl.id = ci.cliente_id
   where ci.id = p_cita_id and ci.negocio_id = v_neg and v_tel is not null
     and public.normalizar_telefono(cl.telefono) = v_tel
     and ci.created_at > now() - interval '1 hour';
  if v_cliente is null then return jsonb_build_object('error', 'cita'); end if;

  select s.id into v_socio
    from public.club_socios s join public.clientes c on c.id = s.cliente_id
   where s.negocio_id = v_neg and s.codigo = upper(btrim(coalesce(p_codigo, ''))) and not s.bloqueado
     and s.cliente_id <> v_cliente and public.normalizar_telefono(c.telefono) is distinct from v_tel;
  if v_socio is null then return jsonb_build_object('error', 'codigo'); end if;

  -- Solo cuenta quien no habia venido nunca.
  if exists (select 1 from public.cobros co where co.negocio_id = v_neg and co.cliente_id = v_cliente and co.estado = 'completado')
     or exists (select 1 from public.citas ci where ci.negocio_id = v_neg and ci.cliente_id = v_cliente
                   and ci.id <> p_cita_id and ci.estado = 'completada') then
    return jsonb_build_object('error', 'ya_cliente');
  end if;

  insert into public.club_invitaciones (negocio_id, socio_id, cliente_id)
  values (v_neg, v_socio, v_cliente) on conflict (negocio_id, cliente_id) do nothing;
  return jsonb_build_object('ok', true, 'fichas', (select a.amigo_nuevo from public.club_ajustes a where a.negocio_id = v_neg));
end;
$function$;

-- ---------------------------------------------------------------------------
-- 6. Lo que ve el negocio
-- ---------------------------------------------------------------------------

-- El club de una persona, para su ficha y para la caja. La crea si hace falta: su enlace existe desde el
-- primer momento en que alguien lo mira.
create function public.club_de_cliente(p_cliente_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_neg text;
  v_a public.club_ajustes%rowtype;
  v_socio uuid;
begin
  select c.negocio_id into v_neg from public.clientes c where c.id = p_cliente_id;
  if v_neg is null then return null; end if;
  perform public.exige_mi_negocio(v_neg, false);
  v_a := public.club_vivo(v_neg);
  if v_a.negocio_id is null then return null; end if;
  v_socio := public.club_asegurar_socio(v_neg, p_cliente_id);

  return (select jsonb_build_object(
    'id', s.id, 'saldo', s.saldo, 'llave', s.llave, 'codigo', s.codigo, 'mayor_edad', s.mayor_edad,
    'de_la_casa', s.de_la_casa, 'bloqueado', s.bloqueado, 'entro_en', s.entro_en, 'abierto', v_a.abierto,
    'mesa', v_a.mesa, 'slug', (select np.slug from public.negocio_portal np where np.negocio_id = v_neg),
    'caducan', case when s.saldo > 0 then s.ultima_visita + make_interval(months => v_a.caduca_meses) end,
    'sobres', (select count(*) from public.club_sobres o where o.socio_id = s.id and o.abierto_en is null and o.caduca_en > now()),
    'vales', coalesce((select jsonb_agg(jsonb_build_object(
        'id', v.id, 'nombre', v.nombre, 'codigo', v.codigo, 'tipo', v.tipo, 'servicio_id', v.servicio_id,
        'producto_id', v.producto_id, 'valor_cents', public.club_valor(v.tipo, v.servicio_id, v.importe_cents),
        'caduca', v.caduca_en) order by v.creado_en)
      from public.club_vales v where v.socio_id = s.id and v.estado = 'pendiente' and v.caduca_en > now()), '[]'::jsonb),
    'movimientos', coalesce((select jsonb_agg(x.j order by x.id desc) from (
        select m.id, jsonb_build_object('fichas', m.fichas, 'motivo', m.motivo, 'cuando', m.creado_en, 'nota', m.nota) as j
          from public.club_movimientos m where m.socio_id = s.id order by m.id desc limit 20) x), '[]'::jsonb))
    from public.club_socios s where s.id = v_socio);
end;
$function$;

-- Lo que acaba de dar un cobro, para ensenarselo a la persona con su QR.
create function public.club_de_cobro(p_cobro_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_c public.cobros%rowtype;
begin
  select * into v_c from public.cobros where id = p_cobro_id;
  if not found then return null; end if;
  perform public.exige_mi_negocio(v_c.negocio_id, false);
  if v_c.cliente_id is null then return null; end if;
  return (select jsonb_build_object(
      'socio', public.club_de_cliente(v_c.cliente_id),
      -- Las de reservar y las del amigo no llevan el cobro apuntado: son suyas las que nacieron con el, a la vez. Una
      -- visita de tres servicios son tres cobros, y si no las contarian los tres.
      'dadas', coalesce((select sum(m.fichas) from public.club_movimientos m
                          where m.socio_id = s.id and (m.ref = p_cobro_id::text
                             or (m.motivo in ('reserva', 'amigo_nuevo') and m.creado_en = v_c.created_at))), 0),
      'sobre', exists (select 1 from public.club_sobres o where o.cobro_id = p_cobro_id))
    from public.club_socios s where s.negocio_id = v_c.negocio_id and s.cliente_id = v_c.cliente_id);
end;
$function$;

-- Quien lleva el negocio: lo mismo que mira exige_mi_negocio(…, true), sin negarse.
create function public.club_gestor()
returns boolean
language sql
stable
set search_path to 'public'
as $function$
  select public.is_staff() or coalesce((select p.role in ('owner', 'admin') from public.profiles p where p.id = (select auth.uid())), false);
$function$;

-- Lo que se cambia de una persona desde su ficha. Las fichas a mano, solo el gestor y con motivo; con `clave`, repetir
-- el mismo envio porque se corto la red no las da dos veces.
create function public.club_cambiar_socio(p_cliente_id uuid, p_cambios jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_neg text;
  v_socio uuid;
  v_fichas integer;
  v_nota text;
  v_gestor boolean;
begin
  select c.negocio_id into v_neg from public.clientes c where c.id = p_cliente_id;
  if v_neg is null then return jsonb_build_object('error', 'cliente'); end if;
  perform public.exige_mi_negocio(v_neg, false);
  if (public.club_vivo(v_neg)).negocio_id is null then return jsonb_build_object('error', 'club'); end if;
  v_gestor := public.club_gestor();
  v_socio := public.club_asegurar_socio(v_neg, p_cliente_id);

  -- Lo que no puede, antes de tocar nada: o se hace todo lo pedido, o nada.
  if (p_cambios ?| array['de_la_casa', 'bloqueado', 'fichas']) and not v_gestor then
    return jsonb_build_object('error', 'solo_gestor');
  end if;
  if p_cambios ? 'mayor_edad' then
    update public.club_socios set mayor_edad = (p_cambios->>'mayor_edad')::boolean where id = v_socio;
  end if;
  if coalesce((p_cambios->>'llave_nueva')::boolean, false) then
    update public.club_socios set llave = encode(extensions.gen_random_bytes(18), 'hex') where id = v_socio;
  end if;
  if p_cambios ? 'de_la_casa' then
    -- Los de la casa prueban la mesa aunque este cerrada: son el equipo, no una forma de abrirla.
    if (p_cambios->>'de_la_casa')::boolean
       and (select count(*) from public.club_socios s where s.negocio_id = v_neg and s.de_la_casa and s.id <> v_socio) >= 15 then
      return jsonb_build_object('error', 'casa_llena');
    end if;
    update public.club_socios set de_la_casa = coalesce((p_cambios->>'de_la_casa')::boolean, false) where id = v_socio;
  end if;
  if p_cambios ? 'bloqueado' then
    update public.club_socios set bloqueado = coalesce((p_cambios->>'bloqueado')::boolean, false) where id = v_socio;
  end if;
  if p_cambios ? 'fichas' then
    v_fichas := (p_cambios->>'fichas')::integer;
    v_nota := btrim(coalesce(p_cambios->>'nota', ''));
    if v_fichas = 0 or abs(v_fichas) > 5000 then return jsonb_build_object('error', 'fichas'); end if;
    if char_length(v_nota) < 3 then return jsonb_build_object('error', 'motivo'); end if;
    if public.club_mover(v_socio, v_fichas, 'ajuste', left(nullif(p_cambios->>'clave', ''), 60), v_nota) is null then return jsonb_build_object('error', 'saldo'); end if;
  end if;
  return public.club_de_cliente(p_cliente_id);
end;
$function$;

-- Vales por dar, con quien los tiene. Con codigo, solo ese.
create function public.club_vales_por_dar(p_codigo text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_neg text := public.my_negocio_id_text();
begin
  if v_neg is null then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(x.j) from (
      select jsonb_build_object('id', v.id, 'nombre', v.nombre, 'codigo', v.codigo, 'tipo', v.tipo, 'fichas', v.fichas,
               'servicio_id', v.servicio_id, 'producto_id', v.producto_id,
               'valor_cents', public.club_valor(v.tipo, v.servicio_id, v.importe_cents), 'creado', v.creado_en, 'caduca', v.caduca_en, 'cliente_id', s.cliente_id, 'cliente', c.nombre) as j
        from public.club_vales v
        left join public.club_socios s on s.id = v.socio_id
        left join public.clientes c on c.id = s.cliente_id
       where v.negocio_id = v_neg and v.estado = 'pendiente' and v.caduca_en > now()
         and (p_codigo is null or v.codigo = upper(regexp_replace(p_codigo, '[^A-Za-z0-9]', '', 'g')))
       order by v.creado_en desc limit 200) x), '[]'::jsonb);
end;
$function$;

create function public.club_dar_vale(p_vale_id uuid, p_cobro_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_v public.club_vales%rowtype;
begin
  select * into v_v from public.club_vales where id = p_vale_id for update;
  if not found then return jsonb_build_object('error', 'vale'); end if;
  perform public.exige_mi_negocio(v_v.negocio_id, false);
  if v_v.estado <> 'pendiente' then return jsonb_build_object('error', v_v.estado, 'usado_en', v_v.usado_en); end if;
  if v_v.caduca_en < now() then return jsonb_build_object('error', 'caducado'); end if;
  if p_cobro_id is not null and not exists (
       select 1 from public.cobros c where c.id = p_cobro_id and c.negocio_id = v_v.negocio_id and c.estado = 'completado') then
    return jsonb_build_object('error', 'cobro');
  end if;

  update public.club_vales
     set estado = 'usado', usado_en = now(), usado_por = (select auth.uid()), cobro_id = p_cobro_id
   where id = v_v.id;

  -- Un premio que sale de la estanteria se descuenta de la estanteria.
  if v_v.tipo = 'producto' and v_v.producto_id is not null
     and exists (select 1 from public.inventario i where i.negocio_id = v_v.negocio_id and i.producto_id = v_v.producto_id) then
    perform public.stock_sacar(v_v.negocio_id, v_v.producto_id, 1, 'regalo', v_v.id, 'vale', 'Premio del club: ' || v_v.nombre);
  end if;
  return jsonb_build_object('ok', true);
end;
$function$;

-- Anular un vale devuelve lo que costo. Solo el gestor.
create function public.club_anular_vale(p_vale_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_v public.club_vales%rowtype;
begin
  select * into v_v from public.club_vales where id = p_vale_id for update;
  if not found then return jsonb_build_object('error', 'vale'); end if;
  perform public.exige_mi_negocio(v_v.negocio_id, true);
  if v_v.estado <> 'pendiente' then return jsonb_build_object('error', v_v.estado); end if;
  update public.club_vales set estado = 'anulado' where id = v_v.id;
  if v_v.fichas > 0 and v_v.socio_id is not null then
    perform public.club_mover(v_v.socio_id, v_v.fichas, 'canje_devuelto', v_v.id::text, v_v.nombre);
  end if;
  return jsonb_build_object('ok', true);
end;
$function$;

-- Cobrar con un vale puesto: o quedan las dos cosas, o ninguna. p_descuento_cents es el descuento entero del
-- ticket, con lo del vale dentro (valor_cents, sin pasar de lo que se cobra). p_clave: la de una venta sin cita, para
-- repetirla sin cobrar dos veces.
create function public.club_cobrar_con_vale(
  p_vale_id uuid, p_metodo text, p_descuento_cents integer, p_propina_cents integer default 0, p_cita_id uuid default null,
  p_lineas jsonb default '[]'::jsonb, p_base_cents integer default null, p_efectivo_cents integer default null,
  p_datafono_cents integer default null, p_profesional_id uuid default null, p_clave uuid default null)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_v public.club_vales%rowtype;
  v_cliente uuid;
  v_cobro uuid;
  v_r jsonb;
begin
  select * into v_v from public.club_vales where id = p_vale_id for update;
  if not found then raise exception 'vale_no_encontrado'; end if;
  perform public.exige_mi_negocio(v_v.negocio_id, false);
  -- El mismo cobro otra vez, porque se perdio la respuesta: el que ya se hizo.
  if v_v.estado = 'usado' then
    select c.id into v_cobro from public.cobros c
     where c.id = v_v.cobro_id and (c.cita_id = p_cita_id or c.idempotency_key = 'venta:' || p_clave);
    if found then return v_cobro; end if;
  end if;
  if v_v.estado <> 'pendiente' or v_v.caduca_en < now() then raise exception 'vale_no_valido'; end if;
  select s.cliente_id into v_cliente from public.club_socios s where s.id = v_v.socio_id;

  if p_cita_id is not null then
    if not exists (select 1 from public.citas c where c.id = p_cita_id and c.negocio_id = v_v.negocio_id and c.cliente_id = v_cliente) then
      raise exception 'vale_de_otra_persona';
    end if;
    v_cobro := public.crear_cobro_desde_cita(p_cita_id, p_metodo, p_propina_cents, p_descuento_cents, p_efectivo_cents,
                                             p_datafono_cents, p_lineas, p_base_cents);
  else
    v_cobro := public.crear_cobro_walkin(p_lineas, p_metodo, p_propina_cents, p_descuento_cents, p_profesional_id, v_cliente, p_clave);
  end if;

  v_r := public.club_dar_vale(p_vale_id, v_cobro);
  if v_r ? 'error' then raise exception 'vale_%', v_r->>'error'; end if;
  return v_cobro;
end;
$function$;

-- Todo lo que se ve en Salon -> Club. Lo facturado, solo a quien lleva el negocio: del resto del equipo, cada uno ve
-- sus cobros y no los de todos.
create function public.club_panel()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_neg text := public.my_negocio_id_text();
  v_a public.club_ajustes%rowtype;
  v_mes timestamptz := public.club_mes_desde();
  v_gestor boolean := public.club_gestor();
begin
  if v_neg is null then return null; end if;
  select * into v_a from public.club_ajustes where negocio_id = v_neg and activo;
  if not found then return null; end if;

  return jsonb_build_object(
    'ajustes', to_jsonb(v_a) - 'negocio_id' - 'activo',
    'slug', (select np.slug from public.negocio_portal np where np.negocio_id = v_neg and np.portal_activo),
    -- Lo que cuesta cada premio y lo que se factura, solo a quien lleva el negocio.
    'premios', coalesce((select jsonb_agg((to_jsonb(p) - 'negocio_id' - case when v_gestor then '' else 'coste_cents' end)
                                          || jsonb_build_object('dados', u.dados) order by p.orden, p.fichas)
                           from public.club_premios p cross join lateral public.club_premio_uso(p.id, null) u
                          where p.negocio_id = v_neg), '[]'::jsonb),
    'cartas', coalesce((select jsonb_agg(to_jsonb(c) - 'negocio_id' order by c.orden, c.nombre)
                          from public.club_cartas c where c.negocio_id = v_neg), '[]'::jsonb),
    'codigos', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'codigo', k.codigo, 'fichas', k.fichas, 'hasta', k.hasta,
                                'max_usos', k.max_usos, 'usos', (select count(*) from public.club_movimientos m
                                   where m.negocio_id = v_neg and m.motivo = 'codigo' and m.ref = k.id::text)) order by k.hasta desc)
                           from public.club_codigos k where k.negocio_id = v_neg and k.hasta > now() - interval '30 days'), '[]'::jsonb),
    'mes', jsonb_build_object(
      -- Abrir la ficha de alguien ya le hace su enlace: cuenta quien ha entrado o ha tenido fichas.
      'personas', (select count(*) from public.club_socios s where s.negocio_id = v_neg
                      and (s.entro_en is not null or exists (select 1 from public.club_movimientos m where m.socio_id = s.id))),
      'dentro', (select count(*) from public.club_socios s where s.negocio_id = v_neg and s.entro_en is not null),
      'dadas', (select coalesce(sum(m.fichas), 0) from public.club_movimientos m where m.negocio_id = v_neg and m.creado_en >= v_mes
                   and m.motivo in ('cobro', 'tienda', 'reserva', 'bienvenida', 'amigo', 'amigo_nuevo', 'codigo', 'sobre', 'ajuste', 'anulacion')),
      'en_la_calle', (select coalesce(sum(s.saldo), 0) from public.club_socios s where s.negocio_id = v_neg),
      'vales', (select count(*) from public.club_vales v where v.negocio_id = v_neg and v.estado = 'usado' and v.usado_en >= v_mes),
      'por_dar', (select count(*) from public.club_vales v where v.negocio_id = v_neg and v.estado = 'pendiente' and v.caduca_en > now()),
      'coste_cents', case when v_gestor then (
                        select coalesce(sum(v.coste_cents), 0) from public.club_vales v
                         where v.negocio_id = v_neg and v.estado = 'usado' and v.usado_en >= v_mes) end,
      'facturado_cents', case when v_gestor then (
                           select coalesce(sum(c.total_cents - c.propina_cents), 0) from public.cobros c
                            where c.negocio_id = v_neg and c.estado = 'completado' and c.cobrado_at >= v_mes) end,
      'jugadas', (select count(*) from public.club_partidas p where p.negocio_id = v_neg and p.creado_en >= v_mes),
      'apostado', (select coalesce(sum(p.apuesta), 0) from public.club_partidas p where p.negocio_id = v_neg and p.creado_en >= v_mes and not p.abierta),
      'devuelto', (select coalesce(sum(p.premio), 0) from public.club_partidas p where p.negocio_id = v_neg and p.creado_en >= v_mes and not p.abierta),
      'amigos', (select count(*) from public.club_invitaciones i where i.negocio_id = v_neg and i.pagada_en >= v_mes)));
end;
$function$;

create function public.club_guardar_ajustes(p_cambios jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_neg text := public.my_negocio_id_text();
  v public.club_ajustes%rowtype;
begin
  if v_neg is null then return jsonb_build_object('error', 'sin_perfil'); end if;
  perform public.exige_mi_negocio(v_neg, true);
  select * into v from public.club_ajustes where negocio_id = v_neg and activo for update;
  if not found then return jsonb_build_object('error', 'club'); end if;

  -- Solo lo que se nombra aqui se puede cambiar, venga lo que venga en p_cambios. Encender el club y dejar
  -- abrir un juego no estan: son del staff.
  v := jsonb_populate_record(v, (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(p_cambios) e
        where e.key in ('abierto', 'por_euro', 'por_euro_tienda', 'por_reservar', 'bienvenida', 'por_amigo', 'amigo_nuevo',
                        'caduca_meses', 'vale_dias', 'mesa', 'tope_tirada', 'tope_numero', 'tope_dia', 'sobres', 'sobre_dias',
                        'coleccion_premio_id')));
  if v.coleccion_premio_id is not null and not exists (
       select 1 from public.club_premios p where p.id = v.coleccion_premio_id and p.negocio_id = v_neg) then
    return jsonb_build_object('error', 'premio');
  end if;
  if v.mesa and cardinality(v.juegos) = 0 then return jsonb_build_object('error', 'mesa_sin_permiso'); end if;
  if v.sobres and not exists (select 1 from public.club_cartas c where c.negocio_id = v_neg and c.activo and c.peso > 0 and c.tipo <> 'premio') then
    return jsonb_build_object('error', 'sin_cartas');
  end if;

  update public.club_ajustes set
    abierto = v.abierto, por_euro = v.por_euro, por_euro_tienda = v.por_euro_tienda,
    por_reservar = v.por_reservar, bienvenida = v.bienvenida, por_amigo = v.por_amigo, amigo_nuevo = v.amigo_nuevo,
    caduca_meses = v.caduca_meses, vale_dias = v.vale_dias, mesa = v.mesa, tope_tirada = v.tope_tirada,
    tope_numero = least(v.tope_numero, v.tope_tirada), tope_dia = v.tope_dia, sobres = v.sobres,
    sobre_dias = v.sobre_dias, coleccion_premio_id = v.coleccion_premio_id, actualizado_en = now()
   where negocio_id = v_neg;
  return public.club_panel();
end;
$function$;

create function public.club_guardar_premio(p_premio jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_neg text := public.my_negocio_id_text();
  v public.club_premios%rowtype;
  v_id uuid := nullif(p_premio->>'id', '')::uuid;
begin
  if v_neg is null then return jsonb_build_object('error', 'sin_perfil'); end if;
  perform public.exige_mi_negocio(v_neg, true);
  if not exists (select 1 from public.club_ajustes where negocio_id = v_neg and activo) then return jsonb_build_object('error', 'club'); end if;

  if v_id is not null then
    select * into v from public.club_premios where id = v_id and negocio_id = v_neg;
    if not found then return jsonb_build_object('error', 'premio'); end if;
  else
    v.id := gen_random_uuid(); v.tipo := 'otro'; v.por_persona := 1; v.coste_cents := 0; v.activo := true; v.creado_en := now();
    select coalesce(max(orden), 0) + 1 into v.orden from public.club_premios where negocio_id = v_neg;
    if (select count(*) from public.club_premios where negocio_id = v_neg) >= 60 then return jsonb_build_object('error', 'demasiados'); end if;
  end if;
  v := jsonb_populate_record(v, p_premio - 'id' - 'negocio_id' - 'creado_en' - 'dados');
  v.negocio_id := v_neg;
  v.nombre := btrim(coalesce(v.nombre, ''));
  v.detalle := nullif(btrim(coalesce(v.detalle, '')), '');
  if v.nombre = '' or char_length(v.nombre) > 60 then return jsonb_build_object('error', 'nombre'); end if;
  if coalesce(v.fichas, 0) not between 1 and 100000 then return jsonb_build_object('error', 'fichas'); end if;
  if v.tipo = 'descuento' and coalesce(v.importe_cents, 0) < 1 then return jsonb_build_object('error', 'importe'); end if;
  if v.tipo <> 'descuento' then v.importe_cents := null; end if;
  if v.tipo <> 'servicio' then v.servicio_id := null; end if;
  if v.tipo <> 'producto' then v.producto_id := null; end if;
  if v.servicio_id is not null and not exists (select 1 from public.servicios s where s.id = v.servicio_id and s.negocio_id = v_neg) then
    return jsonb_build_object('error', 'servicio');
  end if;
  if v.producto_id is not null and not exists (select 1 from public.productos p where p.id = v.producto_id and p.negocio_id = v_neg) then
    return jsonb_build_object('error', 'producto');
  end if;

  insert into public.club_premios select v.*
  on conflict (id) do update set
    nombre = excluded.nombre, detalle = excluded.detalle, tipo = excluded.tipo, servicio_id = excluded.servicio_id,
    producto_id = excluded.producto_id, importe_cents = excluded.importe_cents, fichas = excluded.fichas, al_mes = excluded.al_mes,
    por_persona = excluded.por_persona, coste_cents = excluded.coste_cents, activo = excluded.activo, orden = excluded.orden;
  return public.club_panel();
end;
$function$;

-- Un premio que alguien ya ha cogido no se borra, se retira: sus vales siguen valiendo.
create function public.club_quitar_premio(p_premio_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_neg text := public.my_negocio_id_text();
begin
  if v_neg is null then return jsonb_build_object('error', 'sin_perfil'); end if;
  perform public.exige_mi_negocio(v_neg, true);
  if exists (select 1 from public.club_vales v where v.premio_id = p_premio_id and v.negocio_id = v_neg) then
    update public.club_premios set activo = false where id = p_premio_id and negocio_id = v_neg;
  else
    delete from public.club_premios where id = p_premio_id and negocio_id = v_neg;
  end if;
  return public.club_panel();
end;
$function$;

create function public.club_guardar_carta(p_carta jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_neg text := public.my_negocio_id_text();
  v public.club_cartas%rowtype;
  v_id uuid := nullif(p_carta->>'id', '')::uuid;
begin
  if v_neg is null then return jsonb_build_object('error', 'sin_perfil'); end if;
  perform public.exige_mi_negocio(v_neg, true);
  if not exists (select 1 from public.club_ajustes where negocio_id = v_neg and activo) then return jsonb_build_object('error', 'club'); end if;

  if v_id is not null then
    select * into v from public.club_cartas where id = v_id and negocio_id = v_neg;
    if not found then return jsonb_build_object('error', 'carta'); end if;
  else
    v.id := gen_random_uuid(); v.peso := 10; v.activo := true; v.creado_en := now();
    select coalesce(max(orden), 0) + 1 into v.orden from public.club_cartas where negocio_id = v_neg;
    if (select count(*) from public.club_cartas where negocio_id = v_neg) >= 60 then return jsonb_build_object('error', 'demasiados'); end if;
  end if;
  v := jsonb_populate_record(v, p_carta - 'id' - 'negocio_id' - 'creado_en');
  v.negocio_id := v_neg;
  v.nombre := btrim(coalesce(v.nombre, ''));
  v.detalle := nullif(btrim(coalesce(v.detalle, '')), '');
  if v.nombre = '' or char_length(v.nombre) > 40 then return jsonb_build_object('error', 'nombre'); end if;
  if coalesce(v.tipo, '') not in ('fichas', 'premio', 'coleccion') then return jsonb_build_object('error', 'tipo'); end if;
  if v.tipo = 'fichas' and coalesce(v.fichas, 0) not between 1 and 5000 then return jsonb_build_object('error', 'fichas'); end if;
  if v.tipo <> 'fichas' then v.fichas := null; end if;
  if v.tipo <> 'premio' then v.premio_id := null; end if;
  if v.tipo = 'premio' and not exists (select 1 from public.club_premios p where p.id = v.premio_id and p.negocio_id = v_neg) then
    return jsonb_build_object('error', 'premio');
  end if;

  insert into public.club_cartas select v.*
  on conflict (id) do update set
    nombre = excluded.nombre, detalle = excluded.detalle, tipo = excluded.tipo, fichas = excluded.fichas, premio_id = excluded.premio_id,
    imagen_url = excluded.imagen_url, peso = excluded.peso, al_mes = excluded.al_mes, activo = excluded.activo, orden = excluded.orden;
  return public.club_panel();
end;
$function$;

create function public.club_quitar_carta(p_carta_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_neg text := public.my_negocio_id_text();
begin
  if v_neg is null then return jsonb_build_object('error', 'sin_perfil'); end if;
  perform public.exige_mi_negocio(v_neg, true);
  delete from public.club_cartas where id = p_carta_id and negocio_id = v_neg;
  return public.club_panel();
end;
$function$;

-- Un codigo para decir en un directo. Sin texto, se inventa uno.
create function public.club_crear_codigo(p_codigo text default null, p_fichas integer default 25, p_horas integer default 24, p_max_usos integer default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_neg text := public.my_negocio_id_text();
  v_codigo text := upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if v_neg is null then return jsonb_build_object('error', 'sin_perfil'); end if;
  perform public.exige_mi_negocio(v_neg, true);
  if not exists (select 1 from public.club_ajustes where negocio_id = v_neg and activo) then return jsonb_build_object('error', 'club'); end if;
  if v_codigo = '' then v_codigo := public.club_letras(5); end if;
  if char_length(v_codigo) not between 3 and 16 then return jsonb_build_object('error', 'codigo'); end if;
  if coalesce(p_fichas, 0) not between 1 and 500 then return jsonb_build_object('error', 'fichas'); end if;
  if coalesce(p_horas, 0) not between 1 and 720 then return jsonb_build_object('error', 'horas'); end if;
  if exists (select 1 from public.club_codigos k where k.negocio_id = v_neg and k.codigo = v_codigo) then
    return jsonb_build_object('error', 'repetido');
  end if;
  insert into public.club_codigos (negocio_id, codigo, fichas, max_usos, hasta, creado_por)
  values (v_neg, v_codigo, p_fichas, p_max_usos, now() + make_interval(hours => p_horas), (select auth.uid()));
  return public.club_panel();
end;
$function$;

create function public.club_cerrar_codigo(p_codigo_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_neg text := public.my_negocio_id_text();
begin
  if v_neg is null then return jsonb_build_object('error', 'sin_perfil'); end if;
  perform public.exige_mi_negocio(v_neg, true);
  update public.club_codigos set hasta = now() where id = p_codigo_id and negocio_id = v_neg and hasta > now();
  return public.club_panel();
end;
$function$;

-- Quien esta en el club, los que mas tienen primero. Con texto, busca por nombre o telefono.
create function public.club_personas(p_busca text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_neg text := public.my_negocio_id_text();
  v_b text := nullif(btrim(coalesce(p_busca, '')), '');
begin
  if v_neg is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(x.j) from (
    select jsonb_build_object('cliente_id', c.id, 'nombre', c.nombre, 'saldo', s.saldo, 'mayor_edad', s.mayor_edad,
             'de_la_casa', s.de_la_casa, 'bloqueado', s.bloqueado, 'entro_en', s.entro_en, 'ultima_visita', s.ultima_visita) as j
      from public.club_socios s join public.clientes c on c.id = s.cliente_id
     where s.negocio_id = v_neg
       and (v_b is null or c.nombre ilike '%' || v_b || '%'
            or (v_b ~ '[0-9]{3}' and public.normalizar_telefono(c.telefono) like '%' || regexp_replace(v_b, '\D', '', 'g') || '%'))
     order by s.saldo desc, c.nombre limit 100) x), '[]'::jsonb);
end;
$function$;

-- El staff da o quita el club a un negocio, y dice que juegos puede abrir a sus clientes. Sin parametros,
-- quien lo tiene.
create function public.staff_club(p_negocio_id text default null, p_dar boolean default null, p_juegos text[] default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if not public.is_staff() then raise exception 'solo_staff' using errcode = '42501'; end if;
  if p_negocio_id is not null and p_dar is true then
    if not exists (select 1 from public.profiles p where p.negocio_id = p_negocio_id) then
      return jsonb_build_object('error', 'negocio');
    end if;
    insert into public.club_ajustes (negocio_id, activo) values (p_negocio_id, true)
    on conflict (negocio_id) do update set activo = true, actualizado_en = now();
  elsif p_negocio_id is not null and p_dar is false then
    -- Se apaga, no se borra: las fichas de la gente siguen ahi si vuelve.
    update public.club_ajustes set activo = false, abierto = false, mesa = false, sobres = false, actualizado_en = now()
     where negocio_id = p_negocio_id;
  end if;
  if p_negocio_id is not null and p_juegos is not null then
    if not (p_juegos <@ array['ruleta', 'cartas']::text[]) then return jsonb_build_object('error', 'juego'); end if;
    -- Al quitar el ultimo, la mesa se cierra en el momento.
    update public.club_ajustes set juegos = p_juegos, mesa = mesa and cardinality(p_juegos) > 0, actualizado_en = now()
     where negocio_id = p_negocio_id;
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('negocio_id', a.negocio_id, 'activo', a.activo, 'abierto', a.abierto,
                            'mesa', a.mesa, 'juegos', to_jsonb(a.juegos), 'sobres', a.sobres,
                            'personas', (select count(*) from public.club_socios s where s.negocio_id = a.negocio_id)) order by a.creado_en)
                     from public.club_ajustes a), '[]'::jsonb);
end;
$function$;

-- ---------------------------------------------------------------------------
-- 7. Cada noche: lo que caduca
-- ---------------------------------------------------------------------------

-- Cierra la mano que tenga abierta esa persona y le da lo que llevaba. Quien llama ya la tiene bloqueada.
create function public.club_cobrar_mano(p_socio_id uuid)
returns integer
language plpgsql
set search_path to 'public'
as $function$
declare
  v_m public.club_manos%rowtype;
begin
  select * into v_m from public.club_manos where socio_id = p_socio_id and partida_id is not null;
  if not found then return (select s.saldo from public.club_socios s where s.id = p_socio_id); end if;
  update public.club_partidas set abierta = false, premio = v_m.bote where id = v_m.partida_id;
  update public.club_manos set partida_id = null, bote = 0, racha = 0 where socio_id = p_socio_id;
  return public.club_mover(p_socio_id, v_m.bote, 'cartas', 'sale-' || v_m.partida_id);
end;
$function$;

create function public.club_diario()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  r record;
  v_fichas integer := 0;
  v_vales integer := 0;
  v_sobres integer := 0;
begin
  -- Un vale que caduca devuelve sus fichas: nadie pierde lo que gano por no haber podido pasar.
  for r in select * from public.club_vales v where v.estado = 'pendiente' and v.caduca_en < now() for update skip locked loop
    update public.club_vales set estado = 'caducado' where id = r.id;
    if r.fichas > 0 and r.socio_id is not null then
      perform public.club_mover(r.socio_id, r.fichas, 'canje_devuelto', r.id::text, r.nombre);
    end if;
    v_vales := v_vales + 1;
  end loop;

  for r in
    select s.id, s.saldo from public.club_socios s join public.club_ajustes a on a.negocio_id = s.negocio_id
     where s.saldo > 0 and a.activo and s.ultima_visita < now() - make_interval(months => a.caduca_meses)
       and not exists (select 1 from public.club_vales v where v.socio_id = s.id and v.estado = 'pendiente')
  loop
    perform public.club_mover(r.id, -r.saldo, 'caducidad', public.club_hoy()::text);
    v_fichas := v_fichas + r.saldo;
  end loop;

  -- Una mano de cartas a medias se cobra con lo que llevaba: si la mesa se cierra, nadie pierde su bote.
  for r in select m.socio_id from public.club_manos m where m.partida_id is not null loop
    perform 1 from public.club_socios s where s.id = r.socio_id for update;
    perform public.club_cobrar_mano(r.socio_id);
  end loop;

  -- Un cobro que se guardo sin sus fichas (alguien tenia su ficha ocupada) las recibe ahora. Repetirlo no hace nada.
  for r in
    select c.id from public.cobros c join public.club_ajustes a on a.negocio_id = c.negocio_id and a.activo
     where c.estado = 'completado' and c.cliente_id is not null and c.cobrado_at >= greatest(a.creado_en, now() - interval '3 days')
       and not exists (select 1 from public.club_movimientos m where m.ref = c.id::text and m.motivo in ('cobro', 'tienda'))
  loop
    begin
      perform public.club_apuntar_cobro(r.id);
    exception when others then
      raise warning 'club: el cobro % sigue sin sus fichas (%)', r.id, sqlerrm;
    end;
  end loop;

  delete from public.club_sobres where abierto_en is null and caduca_en < now();
  get diagnostics v_sobres = row_count;
  -- Las jugadas de hace mas de un ano ya no sirven ni para una reclamacion.
  delete from public.club_partidas where creado_en < now() - interval '12 months' and not abierta;
  delete from public.club_codigos k where k.hasta < now() - interval '12 months';

  return jsonb_build_object('vales', v_vales, 'fichas', v_fichas, 'sobres', v_sobres);
end;
$function$;

select cron.schedule('mecha_club_diario', '20 4 * * *', 'select public.club_diario()');

-- ---------------------------------------------------------------------------
-- 8. Permisos: nadie puede llamar a una pieza interna
-- ---------------------------------------------------------------------------

do $bloque$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as firma, p.proname
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and (p.proname like 'club\_%' or p.proname = 'staff_club')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.firma);
    execute format('grant execute on function %s to service_role', f.firma);
  end loop;
end;
$bloque$;

-- Publicas: la persona, con su llave (32 letras al azar, y club_entrar limita los intentos por IP) o, sin ella,
-- solo lo que gana cualquiera y los premios. Cada tirada y cada canje va atado a esa llave y a su propia clave.
grant execute on function public.club_publico(text) to anon, authenticated;
grant execute on function public.club_entrar(text) to anon, authenticated;
grant execute on function public.club_girar(text, jsonb, text) to anon, authenticated;
grant execute on function public.club_jugar_carta(text, text, integer, text, integer, integer) to anon, authenticated;
grant execute on function public.club_canjear(text, uuid, text) to anon, authenticated;
grant execute on function public.club_usar_codigo(text, text) to anon, authenticated;
-- Abrir un sobre pide la llave; que te inviten, la cita recien hecha con su telefono, y con tope por IP.
grant execute on function public.club_abrir_sobre(text, uuid) to anon, authenticated;
grant execute on function public.club_me_invita(text, uuid, text, text) to anon, authenticated;

-- El negocio.
grant execute on function public.club_de_cliente(uuid) to authenticated;
grant execute on function public.club_de_cobro(uuid) to authenticated;
grant execute on function public.club_cambiar_socio(uuid, jsonb) to authenticated;
grant execute on function public.club_vales_por_dar(text) to authenticated;
grant execute on function public.club_dar_vale(uuid, uuid) to authenticated;
grant execute on function public.club_anular_vale(uuid) to authenticated;
grant execute on function public.club_cobrar_con_vale(uuid, text, integer, integer, uuid, jsonb, integer, integer, integer, uuid, uuid) to authenticated;
grant execute on function public.club_panel() to authenticated;
grant execute on function public.club_guardar_ajustes(jsonb) to authenticated;
grant execute on function public.club_guardar_premio(jsonb) to authenticated;
grant execute on function public.club_quitar_premio(uuid) to authenticated;
grant execute on function public.club_guardar_carta(jsonb) to authenticated;
grant execute on function public.club_quitar_carta(uuid) to authenticated;
grant execute on function public.club_crear_codigo(text, integer, integer, integer) to authenticated;
grant execute on function public.club_cerrar_codigo(uuid) to authenticated;
grant execute on function public.club_personas(text) to authenticated;
grant execute on function public.staff_club(text, boolean, text[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 9. Lo que ya existia y ahora tiene que saber del club
-- ---------------------------------------------------------------------------

-- Dos fichas de cliente que eran la misma persona: sus fichas se suman y nada de lo que tenia se pierde.
create function public.club_fusionar(p_maestro uuid, p_duplicado uuid)
returns void
language plpgsql
set search_path to 'public'
as $function$
declare
  d public.club_socios%rowtype;
  m public.club_socios%rowtype;
begin
  for d in select * from public.club_socios where cliente_id = p_duplicado for update loop
    select * into m from public.club_socios where negocio_id = d.negocio_id and cliente_id = p_maestro for update;
    if not found then
      update public.club_socios set cliente_id = p_maestro where id = d.id;
      continue;
    end if;

    -- Una mano a medias se cobra con lo que llevaba.
    d.saldo := public.club_cobrar_mano(d.id);
    perform public.club_mover(m.id, d.saldo, 'fusion', d.id::text);

    update public.club_vales set socio_id = m.id where socio_id = d.id;
    update public.club_sobres set socio_id = m.id where socio_id = d.id;
    update public.club_partidas set socio_id = m.id where socio_id = d.id;
    update public.club_invitaciones set socio_id = m.id where socio_id = d.id;
    delete from public.club_socios where id = d.id;
    -- Si solo habia entrado con el enlace del duplicado, ese es el que lleva en el movil.
    update public.club_socios set
      llave = case when m.entro_en is null and d.entro_en is not null then d.llave else llave end,
      entro_en = least(m.entro_en, d.entro_en),
      mayor_edad = coalesce(m.mayor_edad, d.mayor_edad),
      de_la_casa = m.de_la_casa or d.de_la_casa,
      bloqueado = m.bloqueado or d.bloqueado,
      ultima_visita = greatest(m.ultima_visita, d.ultima_visita)
     where id = m.id;
  end loop;

  delete from public.club_invitaciones i
   where i.cliente_id = p_duplicado
     and exists (select 1 from public.club_invitaciones o where o.negocio_id = i.negocio_id and o.cliente_id = p_maestro);
  update public.club_invitaciones set cliente_id = p_maestro where cliente_id = p_duplicado;
end;
$function$;
revoke all on function public.club_fusionar(uuid, uuid) from public, anon, authenticated;
grant execute on function public.club_fusionar(uuid, uuid) to service_role;

-- Se parchea el cuerpo DESPLEGADO, y si no aparece el texto esto falla y se ve.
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

select pg_temp.parchear('public.fusionar_clientes(uuid, uuid)',
  $t$  delete from public.clientes where id = p_duplicado and negocio_id = v_negocio_id;$t$,
  $t$  perform public.club_fusionar(p_maestro, p_duplicado);

  delete from public.clientes where id = p_duplicado and negocio_id = v_negocio_id;$t$);

-- Quien pide que se borren sus datos sale del club: con el se van sus movimientos, sus jugadas y sus sobres.
-- Los vales que ya se dieron se quedan sin nombre: son cuentas del negocio.
select pg_temp.parchear('public.anonimizar_cliente_datos(text, uuid)',
  $t$  delete from cliente_contactos where cliente_id = p_cliente_id and negocio_id = p_negocio_id;$t$,
  $t$  delete from club_invitaciones where cliente_id = p_cliente_id and negocio_id = p_negocio_id;
  delete from club_socios where cliente_id = p_cliente_id and negocio_id = p_negocio_id;
  delete from cliente_contactos where cliente_id = p_cliente_id and negocio_id = p_negocio_id;$t$);

select pg_temp.parchear('public.baja_salon_clasificacion()',
  $t$    ('conversaciones', 'borrar', true),$t$,
  $t$    ('club_invitaciones', 'borrar', false),
    ('club_movimientos', 'borrar', true),
    ('club_partidas', 'borrar', false),
    ('club_sobres', 'borrar', false),
    ('club_vales', 'borrar', true),
    ('club_socios', 'borrar', true),
    ('conversaciones', 'borrar', true),$t$);
select pg_temp.parchear('public.baja_salon_clasificacion()',
  $t$    ('comisiones', 'sin_datos', true),$t$,
  $t$    ('club_ajustes', 'sin_datos', false),
    ('club_cartas', 'sin_datos', false),
    ('club_codigos', 'sin_datos', false),
    ('club_premios', 'sin_datos', true),
    ('comisiones', 'sin_datos', true),$t$);

-- La llave del club abre la pagina de esa persona: tampoco se reparte en un fichero.
select pg_temp.parchear('public.exportar_negocio_datos(text)',
  $t$array[''token'', ''firma_token'']$t$,
  $t$array[''token'', ''firma_token'', ''llave'']$t$);

-- Y quien pide una copia de sus datos se lleva tambien los del club.
select pg_temp.parchear('public.exportar_datos_cliente(uuid)',
  $t$    'recompensas', coalesce((select jsonb_agg(to_jsonb(rc)) from recompensas_canjeadas rc$t$,
  $t$    'club', (select jsonb_build_object('fichas', s.saldo, 'desde', s.alta_en, 'mayor_edad', s.mayor_edad,
                'movimientos', coalesce((select jsonb_agg(jsonb_build_object('fichas', m.fichas, 'motivo', m.motivo, 'cuando', m.creado_en)
                                                          order by m.id) from club_movimientos m where m.socio_id = s.id), '[]'::jsonb),
                'jugadas', coalesce((select jsonb_agg(jsonb_build_object('juego', p.juego, 'apuesta', p.apuesta, 'premio', p.premio,
                                                                         'cuando', p.creado_en) order by p.id) from club_partidas p where p.socio_id = s.id), '[]'::jsonb),
                'vales', coalesce((select jsonb_agg(jsonb_build_object('nombre', v.nombre, 'estado', v.estado, 'cuando', v.creado_en)
                                                    order by v.creado_en) from club_vales v where v.socio_id = s.id), '[]'::jsonb))
              from club_socios s where s.cliente_id = p_cliente_id and s.negocio_id = v_negocio_id),
    'recompensas', coalesce((select jsonb_agg(to_jsonb(rc)) from recompensas_canjeadas rc$t$);

-- Las publicas del club, en las dos listas de la vigilancia. Van con la llave personal o con el slug.
select pg_temp.parchear('public.vigilancia_bd()',
  $t$'vigilancia_bd', 'red_buscar', 'red_avisame'$t$,
  $t$'vigilancia_bd', 'red_buscar', 'red_avisame',
    'club_entrar', 'club_girar', 'club_jugar_carta', 'club_canjear', 'club_usar_codigo', 'club_abrir_sobre'$t$);
select pg_temp.parchear('public.vigilancia_bd_superficie_anon()',
  $t$    'red_buscar', 'red_avisame', 'crear_cita_publica_red',$t$,
  $t$    'red_buscar', 'red_avisame', 'crear_cita_publica_red',
    -- Club de fichas (20261222200000): quien entra lleva su llave personal, que solo da el local.
    'club_publico', 'club_entrar', 'club_girar', 'club_jugar_carta', 'club_canjear', 'club_usar_codigo',
    'club_abrir_sobre', 'club_me_invita',$t$);

-- El saldo de cada persona es la suma de sus movimientos. Si un dia no cuadra, alguien ha escrito por fuera
-- de club_mover(), y con fichas que se cambian por premios eso es dinero.
select pg_temp.parchear('public.vigilancia_bd_invariantes()',
  $t$  RETURN;
END;$t$,
  $t$  RETURN QUERY
  SELECT
    'bd-invariantes/club-saldo:' || s.negocio_id,
    'bloqueante',
    'coherencia',
    s.negocio_id || ': ' || count(*) || ' persona(s) del club con un saldo que no cuadra',
    'El saldo de club_socios no es la suma de sus club_movimientos. La unica que los toca es '
    || 'club_mover(), y lo hace en la misma transaccion: si no cuadran, alguien ha escrito por fuera. '
    || 'Las fichas se cambian por premios, asi que esto es dinero del negocio.'
  FROM (
    SELECT k.negocio_id, k.id, k.saldo, coalesce(sum(m.fichas), 0) AS suma
    FROM public.club_socios k
    LEFT JOIN public.club_movimientos m ON m.socio_id = k.id
    GROUP BY k.negocio_id, k.id, k.saldo
  ) s
  WHERE s.saldo <> s.suma
  GROUP BY s.negocio_id;

  RETURN;
END;$t$);
