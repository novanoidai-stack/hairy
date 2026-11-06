-- El plan se hace cumplir (H-2.3). Hasta hoy solo lo decia la barra lateral, y solo para dos
-- de las seis funciones de Estudio: un salon de Esencial (39 EUR) tenia lo mismo que uno de
-- Estudio (59 EUR) entrando por el movil, por URL o por la API.
--
-- Solo se frena CREAR. Cambiar o borrar lo que ya existe sigue funcionando a proposito:
-- anonimizar_cliente y fusionar_clientes tocan presupuestos y lista_espera, y un salon que
-- baja de plan no puede perder el derecho de supresion ni la limpieza de sus datos.
--
-- Solo aplica con sesion de usuario: el portal, los crons y las edges entran con uid nulo.
-- La lista de funciones de Estudio es la de PLAN_FUNCIONES en lib/planes.ts: cambiar una es
-- cambiar las dos (skill precios-y-planes).

create or replace function public.plan_incluye(p_negocio_id text, p_funcion text)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select case public.plan_del_negocio(p_negocio_id)
    when 'estudio' then true
    when 'full' then true
    when 'esencial' then p_funcion not in
      ('presupuestos', 'inventario', 'resenas', 'senales', 'campanas', 'lista_espera')
    else false
  end;
$$;

revoke all on function public.plan_incluye(text, text) from public, anon;
grant execute on function public.plan_incluye(text, text) to authenticated, service_role;

comment on function public.plan_incluye(text, text) is
  'Espejo en BD de PLAN_FUNCIONES (lib/planes.ts). Fuente unica del gating de plan en servidor.';

create or replace function public.exige_funcion_del_plan()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := (select auth.uid());
  v_neg text;
begin
  if v_uid is null or (select public.is_staff()) then
    return null;
  end if;

  select p.negocio_id into v_neg from public.profiles p where p.id = v_uid;
  if v_neg is null or v_neg = 'demo_salon_001' then
    return null;
  end if;

  if not public.plan_incluye(v_neg, tg_argv[0]) then
    raise exception 'plan_insuficiente'
      using errcode = '42501',
            hint = 'Esta funcion es del plan Estudio.';
  end if;
  return null;
end;
$$;

create or replace trigger trg_plan_presupuestos before insert on public.presupuestos
  for each statement execute function public.exige_funcion_del_plan('presupuestos');
create or replace trigger trg_plan_productos before insert on public.productos
  for each statement execute function public.exige_funcion_del_plan('inventario');
create or replace trigger trg_plan_campanas before insert on public.campanas
  for each statement execute function public.exige_funcion_del_plan('campanas');
create or replace trigger trg_plan_lista_espera before insert on public.lista_espera
  for each statement execute function public.exige_funcion_del_plan('lista_espera');

-- Las senales nacen de un servicio con prepago: en Esencial no se puede activar. La ficha
-- de cita las calcula aparte, y por eso deposito_dinamico_cents devuelve 0.
create or replace function public.servicio_prepago_exige_plan()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.prepago_requerido is true
     and (tg_op = 'INSERT' or old.prepago_requerido is distinct from true)
     and (select auth.uid()) is not null
     and new.negocio_id <> 'demo_salon_001'
     and not (select public.is_staff())
     and not public.plan_incluye(new.negocio_id, 'senales') then
    raise exception 'plan_insuficiente'
      using errcode = '42501',
            hint = 'Cobrar senal es del plan Estudio.';
  end if;
  return new;
end;
$$;

create or replace trigger trg_plan_servicio_prepago
  before insert or update of prepago_requerido on public.servicios
  for each row execute function public.servicio_prepago_exige_plan();

create or replace function public.deposito_dinamico_cents(p_cliente_id uuid, p_servicio_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_negocio text;
  v_precio numeric;
  v_base_cents int;
  v_activo boolean;
  v_factor numeric;
  v_uf int;
  v_ua int;
  v_tier text;
  v_precio_cents int;
begin
  select negocio_id, precio into v_negocio, v_precio from public.servicios where id = p_servicio_id;
  -- El negocio sale del SERVICIO, que es de donde ya salia la config.
  -- `_lista_espera_ofrecer` la llama por dentro con uid nulo: pasa a proposito.
  perform public.exige_mi_negocio(v_negocio);
  if not public.plan_incluye(v_negocio, 'senales') then
    return 0;
  end if;
  v_base_cents := coalesce(public.importe_senal_servicio(p_servicio_id), 0);
  v_precio_cents := coalesce(round(coalesce(v_precio,0) * 100)::int, 0);

  select coalesce((config->>'depositoDinamicoActivo')::boolean, false),
         coalesce((config->>'depositoFactorRiesgo')::numeric, 2),
         coalesce((config->>'depositoUmbralFiableCompletadas')::int, 3),
         coalesce((config->>'depositoUmbralAltoNoShows')::int, 2)
    into v_activo, v_factor, v_uf, v_ua
    from public.negocio_config where negocio_id = v_negocio;

  if not coalesce(v_activo, false) then
    return v_base_cents;
  end if;

  v_tier := public.perfil_riesgo_cliente(p_cliente_id, coalesce(v_uf,3), coalesce(v_ua,2));
  if v_tier = 'exento' then return 0; end if;
  if v_tier = 'alto'   then return v_precio_cents; end if;
  if v_tier = 'riesgo' then return least(round(v_base_cents * coalesce(v_factor,2))::int, v_precio_cents); end if;
  return v_base_cents;
end;
$$;

notify pgrst, 'reload schema';
