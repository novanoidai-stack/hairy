-- Sacar y meter efectivo del cajon sin que sea un gasto.
--
-- El dueno se lleva 200 EUR al banco a mediodia, o mete cambio porque se ha quedado sin monedas. Eso
-- no es un gasto ni una venta, y hoy no hay donde apuntarlo: el arqueo sale con un descuadre que no
-- existe y se acaba perdiendo la confianza en el numero. Cada movimiento queda con quien lo hizo y
-- cuando, y entra en lo que deberia haber en el cajon.
--
-- Depende de 20261106222819_venta_entera_y_gastos_en_el_arqueo: caja_sesion_abierta y cerrar_caja
-- parten de esa version. Si se aplica antes, se pierden los gastos en el arqueo.

create table if not exists public.caja_movimientos (
  id uuid primary key default gen_random_uuid(),
  negocio_id text not null,
  sesion_caja_id uuid not null references public.sesiones_caja(id) on delete restrict,
  tipo text not null check (tipo in ('retirada', 'ingreso')),
  importe_cents integer not null check (importe_cents > 0),
  nota text,
  creado_por uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

comment on table public.caja_movimientos is 'Efectivo que sale o entra en el cajon sin ser venta ni gasto. Solo se escribe por registrar_movimiento_caja.';

create index if not exists caja_movimientos_sesion_idx on public.caja_movimientos (sesion_caja_id);

alter table public.caja_movimientos enable row level security;

-- Lee quien lleva la caja, igual que sesiones_caja. Escribir, solo por la RPC.
create policy caja_movimientos_select_gestor on public.caja_movimientos
  for select to authenticated
  using (
    negocio_id = (select public.my_negocio_id_text())
    and exists (
      select 1 from public.profiles p
       where p.id = (select auth.uid())
         and p.role = any (array['owner', 'admin', 'recepcion'])
    )
  );

revoke insert, update, delete, truncate on public.caja_movimientos from anon, authenticated;

alter table public.sesiones_caja add column if not exists teorico_movimientos_cents integer;

-- Neto de la sesion: lo metido menos lo sacado. Interna: solo la llaman las RPC de abajo.
create or replace function public.movimientos_efectivo_de_sesion(p_sesion_id uuid)
returns integer
language sql
stable
security definer
set search_path to 'public'
as $fn$
  select coalesce(sum(case when m.tipo = 'ingreso' then m.importe_cents else -m.importe_cents end), 0)::integer
    from public.caja_movimientos m
   where m.sesion_caja_id = p_sesion_id;
$fn$;

revoke all on function public.movimientos_efectivo_de_sesion(uuid) from public, anon, authenticated;

create or replace function public.registrar_movimiento_caja(p_tipo text, p_importe_cents integer, p_nota text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_negocio text;
  v_rol text;
  v_sesion uuid;
begin
  select p.negocio_id, p.role into v_negocio, v_rol
  from profiles p where p.id = auth.uid();

  if v_negocio is null then
    return jsonb_build_object('ok', false, 'error', 'Usuario sin salon');
  end if;
  if v_rol not in ('owner', 'admin', 'recepcion') then
    return jsonb_build_object('ok', false, 'error', 'No tienes permiso para mover dinero de la caja');
  end if;
  if p_tipo not in ('retirada', 'ingreso') then
    return jsonb_build_object('ok', false, 'error', 'Di si sacas o metes dinero');
  end if;
  if coalesce(p_importe_cents, 0) <= 0 then
    return jsonb_build_object('ok', false, 'error', 'El importe tiene que ser mayor que cero');
  end if;

  select id into v_sesion from sesiones_caja
  where negocio_id = v_negocio and estado = 'abierta' limit 1
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'No hay ninguna caja abierta');
  end if;

  insert into caja_movimientos (negocio_id, sesion_caja_id, tipo, importe_cents, nota, creado_por)
  values (v_negocio, v_sesion, p_tipo, p_importe_cents, nullif(btrim(coalesce(p_nota, '')), ''), auth.uid());

  return jsonb_build_object('ok', true);
end;
$function$;

revoke all on function public.registrar_movimiento_caja(text, integer, text) from public, anon;
grant execute on function public.registrar_movimiento_caja(text, integer, text) to authenticated;

CREATE OR REPLACE FUNCTION public.caja_sesion_abierta()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_negocio text;
  v_sesion sesiones_caja%rowtype;
  v_cobros integer;
  v_efectivo integer;
begin
  v_negocio := (select my_negocio_id_text());
  if v_negocio is null then
    return jsonb_build_object('ok', false, 'error', 'Usuario sin salon');
  end if;

  select * into v_sesion from sesiones_caja
  where negocio_id = v_negocio and estado = 'abierta' limit 1;

  if not found then
    return jsonb_build_object('ok', true, 'abierta', false);
  end if;

  select count(*), coalesce(sum(efectivo_cents), 0) into v_cobros, v_efectivo from cobros
  where sesion_caja_id = v_sesion.id and estado = 'completado';

  return jsonb_build_object(
    'ok', true,
    'abierta', true,
    'sesion_id', v_sesion.id,
    'abierta_at', v_sesion.abierta_at,
    'fondo_inicial_cents', v_sesion.fondo_inicial_cents,
    'cobros', v_cobros,
    'efectivo_cents', v_efectivo,
    'gastos_efectivo_cents', public.gastos_efectivo_de_sesion(v_negocio, v_sesion.abierta_at),
    'movimientos_cents', public.movimientos_efectivo_de_sesion(v_sesion.id)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.cerrar_caja(p_contado_efectivo_cents integer, p_contado_datafono_cents integer DEFAULT NULL::integer, p_notas text DEFAULT NULL::text, p_contado_bizum_cents integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_negocio text;
  v_rol text;
  v_sesion sesiones_caja%rowtype;
  v_efectivo integer;
  v_datafono integer;
  v_online integer;
  v_bizum integer;
  v_propinas integer;
  v_gastos integer;
  v_movimientos integer;
  v_teorico_caja integer;
  v_descuadre integer;
  v_z integer;
begin
  select p.negocio_id, p.role into v_negocio, v_rol
  from profiles p where p.id = auth.uid();

  if v_negocio is null then
    return jsonb_build_object('ok', false, 'error', 'Usuario sin salon');
  end if;
  if v_rol not in ('owner', 'admin', 'recepcion') then
    return jsonb_build_object('ok', false, 'error', 'No tienes permiso para cerrar la caja');
  end if;
  if p_contado_efectivo_cents is null or p_contado_efectivo_cents < 0 then
    return jsonb_build_object('ok', false, 'error', 'Cuenta el efectivo antes de cerrar');
  end if;

  select * into v_sesion from sesiones_caja
  where negocio_id = v_negocio and estado = 'abierta' limit 1
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'No hay ninguna caja abierta');
  end if;

  select
    coalesce(sum(c.efectivo_cents), 0),
    coalesce(sum(c.datafono_cents), 0),
    coalesce(sum(case when coalesce(c.bizum_cents, 0) > 0 then coalesce(c.online_cents, 0) when c.metodo = 'bizum' then 0 else coalesce(c.online_cents, 0) end), 0),
    coalesce(sum(case when coalesce(c.bizum_cents, 0) > 0 then c.bizum_cents when c.metodo = 'bizum' then coalesce(c.online_cents, 0) else 0 end), 0),
    coalesce(sum(c.propina_cents), 0)
  into v_efectivo, v_datafono, v_online, v_bizum, v_propinas
  from cobros c
  where c.sesion_caja_id = v_sesion.id and c.estado = 'completado';

  v_gastos := public.gastos_efectivo_de_sesion(v_negocio, v_sesion.abierta_at);
  v_movimientos := public.movimientos_efectivo_de_sesion(v_sesion.id);
  v_teorico_caja := v_sesion.fondo_inicial_cents + v_efectivo - v_gastos + v_movimientos;
  v_descuadre := p_contado_efectivo_cents - v_teorico_caja;

  select coalesce(max(numero_z), 0) + 1 into v_z
  from sesiones_caja
  where negocio_id = v_negocio and ejercicio = v_sesion.ejercicio;

  update sesiones_caja set
    estado = 'cerrada',
    cerrada_at = now(),
    cerrada_por = auth.uid(),
    numero_z = v_z,
    contado_efectivo_cents = p_contado_efectivo_cents,
    contado_datafono_cents = p_contado_datafono_cents,
    contado_bizum_cents = p_contado_bizum_cents,
    teorico_efectivo_cents = v_teorico_caja,
    teorico_datafono_cents = v_datafono,
    teorico_online_cents = v_online,
    teorico_bizum_cents = v_bizum,
    teorico_propinas_cents = v_propinas,
    teorico_gastos_cents = v_gastos,
    teorico_movimientos_cents = v_movimientos,
    descuadre_cents = v_descuadre,
    notas = p_notas
  where id = v_sesion.id;

  return jsonb_build_object(
    'ok', true,
    'sesion_id', v_sesion.id,
    'numero_z', v_z,
    'teorico_efectivo_cents', v_teorico_caja,
    'contado_efectivo_cents', p_contado_efectivo_cents,
    'descuadre_cents', v_descuadre,
    'teorico_datafono_cents', v_datafono,
    'teorico_online_cents', v_online,
    'teorico_bizum_cents', v_bizum,
    'teorico_propinas_cents', v_propinas,
    'gastos_efectivo_cents', v_gastos,
    'movimientos_cents', v_movimientos,
    'fondo_inicial_cents', v_sesion.fondo_inicial_cents
  );
end;
$function$;
