-- Las tarjetas regalo cuadran en la caja (23 dic 2026)
--
-- Que pasaba. Al pagar con tarjeta regalo el cobro se guarda entero en la forma de pago elegida, y de la tarjeta solo
-- baja el saldo. El cierre no lo miraba: un corte de 17 EUR pagado con tarjeta eran 17 EUR que faltaban en el cajon.
-- Anular ese cobro no devolvia el saldo, y anular la venta de una tarjeta la dejaba viva. Y con varias citas en un
-- ticket el importe entero se descontaba del primer cobro, aunque valiera menos.
--
-- Reglas que conviene no romper:
--   * Los importes de un cobro no se tocan (Ley Antifraude). Lo que puso la tarjeta se lee de sus movimientos.
--   * La tarjeta se resta de la forma de pago del cobro; si es mixto, del datafono, que es donde ese cobro apunta todo
--     lo que no fue efectivo (components/pos/CobroSheet.tsx). La pantalla hace lo mismo en porFormaDePago(), en
--     lib/caja/resumenDia.ts: si cambia una, cambia la otra, o el dia y el cierre dejan de cuadrar.
--   * El saldo de una tarjeta es siempre la suma de sus movimientos.
--
-- aplicar_tarjeta_regalo_a_cobro se queda para las paginas que ya estuvieran abiertas. Apunta todo en el primer cobro,
-- y a la caja le da igual: suma por sesion y forma de pago, y un ticket va entero en la misma.

-- 1. Lo que ha entrado en una sesion ------------------------------------------------------------------------------

-- Cada forma de pago ya sin lo que puso la tarjeta regalo, que va aparte. Las tres funciones de caja leen de aqui para
-- que no puedan decir cosas distintas. El Bizum de antes venia en online_cents (cobros_encaminar_bizum).
create or replace function public.cobrado_en_sesion(p_sesion_id uuid)
returns table (
  cobros integer, total_cents integer, efectivo_cents integer, datafono_cents integer, online_cents integer,
  bizum_cents integer, regalo_cents integer, propinas_cents integer, descuentos_cents integer
)
language sql
stable
security definer
set search_path to 'public'
as $function$
  select count(*)::integer,
         coalesce(sum(c.total_cents), 0)::integer,
         coalesce(sum(c.efectivo_cents - case when c.metodo = 'efectivo' then r.cents else 0 end), 0)::integer,
         coalesce(sum(c.datafono_cents - case when c.metodo in ('datafono', 'mixto') then r.cents else 0 end), 0)::integer,
         coalesce(sum(case when b.de_antes then 0 else c.online_cents end - case when c.metodo = 'online' then r.cents else 0 end), 0)::integer,
         coalesce(sum(case when b.de_antes then c.online_cents else coalesce(c.bizum_cents, 0) end - case when c.metodo = 'bizum' then r.cents else 0 end), 0)::integer,
         coalesce(sum(r.cents), 0)::integer,
         coalesce(sum(c.propina_cents), 0)::integer,
         coalesce(sum(c.descuento_cents), 0)::integer
    from public.cobros c
    cross join lateral (
      select coalesce(-sum(m.importe_cents), 0) as cents
        from public.tarjetas_regalo_movimientos m
       where m.cobro_id = c.id and m.importe_cents < 0
    ) r
    cross join lateral (select c.metodo = 'bizum' and coalesce(c.bizum_cents, 0) = 0 as de_antes) b
   where c.sesion_caja_id = p_sesion_id and c.estado = 'completado';
$function$;
comment on function public.cobrado_en_sesion(uuid) is
  'Lo cobrado en una sesion de caja por cada forma de pago, con lo pagado con tarjeta regalo aparte. Interna.';
revoke all on function public.cobrado_en_sesion(uuid) from public, anon, authenticated;

alter table public.sesiones_caja add column if not exists teorico_regalo_cents integer;
comment on column public.sesiones_caja.teorico_regalo_cents is
  'Lo pagado con tarjetas regalo en la sesion. No entra en el cajon: ese dinero entro al venderlas.';

create or replace function public.caja_sesion_abierta()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_negocio text;
  v_sesion sesiones_caja%rowtype;
  v_cobrado record;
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

  select * into v_cobrado from public.cobrado_en_sesion(v_sesion.id);

  return jsonb_build_object(
    'ok', true,
    'abierta', true,
    'sesion_id', v_sesion.id,
    'abierta_at', v_sesion.abierta_at,
    'fondo_inicial_cents', v_sesion.fondo_inicial_cents,
    'cobros', v_cobrado.cobros,
    'efectivo_cents', v_cobrado.efectivo_cents,
    'regalo_cents', v_cobrado.regalo_cents,
    'gastos_efectivo_cents', public.gastos_efectivo_de_sesion(v_negocio, v_sesion.abierta_at),
    'movimientos_cents', public.movimientos_efectivo_de_sesion(v_sesion.id)
  );
end;
$function$;

create or replace function public.cerrar_caja(p_contado_efectivo_cents integer, p_contado_datafono_cents integer default null, p_notas text default null, p_contado_bizum_cents integer default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_negocio text;
  v_rol text;
  v_sesion sesiones_caja%rowtype;
  v_cobrado record;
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

  select * into v_cobrado from public.cobrado_en_sesion(v_sesion.id);
  v_gastos := public.gastos_efectivo_de_sesion(v_negocio, v_sesion.abierta_at);
  v_movimientos := public.movimientos_efectivo_de_sesion(v_sesion.id);
  v_teorico_caja := v_sesion.fondo_inicial_cents + v_cobrado.efectivo_cents - v_gastos + v_movimientos;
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
    teorico_datafono_cents = v_cobrado.datafono_cents,
    teorico_online_cents = v_cobrado.online_cents,
    teorico_bizum_cents = v_cobrado.bizum_cents,
    teorico_regalo_cents = v_cobrado.regalo_cents,
    teorico_propinas_cents = v_cobrado.propinas_cents,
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
    'teorico_datafono_cents', v_cobrado.datafono_cents,
    'teorico_online_cents', v_cobrado.online_cents,
    'teorico_bizum_cents', v_cobrado.bizum_cents,
    'teorico_regalo_cents', v_cobrado.regalo_cents,
    'teorico_propinas_cents', v_cobrado.propinas_cents,
    'gastos_efectivo_cents', v_gastos,
    'movimientos_cents', v_movimientos,
    'fondo_inicial_cents', v_sesion.fondo_inicial_cents
  );
end;
$function$;

-- bizum_cents no salia, asi que un cierre con Bizum ensenaba formas de pago que no sumaban el total.
create or replace function public.informe_z(p_sesion_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_negocio text;
  v_rol text;
  v_sesion sesiones_caja%rowtype;
  v_totales jsonb;
  v_por_profesional jsonb;
begin
  select p.negocio_id, p.role into v_negocio, v_rol
  from profiles p where p.id = auth.uid();

  if v_negocio is null or v_rol not in ('owner', 'admin', 'recepcion') then
    return jsonb_build_object('ok', false, 'error', 'No tienes permiso para ver el cierre');
  end if;

  select * into v_sesion from sesiones_caja
  where id = p_sesion_id and negocio_id = v_negocio;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Ese cierre no es de este salon');
  end if;

  select to_jsonb(t) into v_totales from public.cobrado_en_sesion(v_sesion.id) t;

  select coalesce(jsonb_agg(jsonb_build_object(
    'profesional_id', t.profesional_id,
    'nombre', t.nombre,
    'cobros', t.n,
    'total_cents', t.total
  ) order by t.total desc), '[]'::jsonb) into v_por_profesional
  from (
    select c.profesional_id, pr.nombre, count(*) as n, sum(c.total_cents) as total
    from cobros c
    left join profesionales pr on pr.id = c.profesional_id
    where c.sesion_caja_id = v_sesion.id and c.estado = 'completado'
    group by c.profesional_id, pr.nombre
  ) t;

  return jsonb_build_object(
    'ok', true,
    'numero_z', v_sesion.numero_z,
    'ejercicio', v_sesion.ejercicio,
    'estado', v_sesion.estado,
    'abierta_at', v_sesion.abierta_at,
    'cerrada_at', v_sesion.cerrada_at,
    'fondo_inicial_cents', v_sesion.fondo_inicial_cents,
    'contado_efectivo_cents', v_sesion.contado_efectivo_cents,
    'teorico_efectivo_cents', v_sesion.teorico_efectivo_cents,
    'descuadre_cents', v_sesion.descuadre_cents,
    'notas', v_sesion.notas,
    'totales', v_totales,
    'por_profesional', v_por_profesional
  );
end;
$function$;

-- 2. Pagar con la tarjeta -----------------------------------------------------------------------------------------

-- Reparte p_importe_cents entre los cobros de un ticket, en el orden en que llegan. De cada uno paga como mucho lo que
-- se cobro en el local sin la propina: la senal y lo de un enlace (online_cents) ya estaban pagados. Todo o nada, y
-- devuelve lo que la tarjeta ha puesto entre todos.
--
-- p_importe_cents es lo que tiene que pagar de todo el ticket, no lo que falta: lo que esa tarjeta ya hubiera puesto en
-- esos cobros cuenta, y en uno que ya pago no pone mas. Asi se puede repetir sin gastar dos veces, y si un ticket se
-- cobra a trozos se llama otra vez con los cobros nuevos.
create or replace function public.pagar_con_tarjeta_regalo(p_tarjeta_id uuid, p_cobros uuid[], p_importe_cents integer)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_negocio text;
  v_tarjeta public.tarjetas_regalo%rowtype;
  v_puesto integer;
  v_toca integer;
  c record;
begin
  if p_importe_cents is null or p_importe_cents <= 0 then raise exception 'importe_invalido'; end if;

  select k.negocio_id into v_negocio from public.cobros k where k.id = any(p_cobros) limit 1;
  if not found then raise exception 'cobro_no_encontrado'; end if;
  perform public.exige_mi_negocio(v_negocio, false);

  -- Primero los cobros y luego la tarjeta, el mismo orden en que los coge anular: dos a la vez se esperan, no se bloquean.
  perform 1 from public.cobros k where k.id = any(p_cobros) and k.negocio_id = v_negocio order by k.id for update;
  if exists (
    select 1 from unnest(p_cobros) as pedido(id)
     where not exists (select 1 from public.cobros k where k.id = pedido.id and k.negocio_id = v_negocio and k.estado = 'completado')
  ) then raise exception 'cobro_no_encontrado'; end if;

  select * into v_tarjeta from public.tarjetas_regalo where id = p_tarjeta_id and negocio_id = v_negocio for update;
  if not found then raise exception 'tarjeta_no_encontrada'; end if;

  select coalesce(-sum(m.importe_cents), 0)::integer into v_puesto
    from public.tarjetas_regalo_movimientos m
   where m.tarjeta_id = p_tarjeta_id and m.cobro_id = any(p_cobros) and m.importe_cents < 0;

  for c in
    select k.id,
           least(k.total_cents - k.propina_cents - k.online_cents,
                 case when k.metodo = 'mixto' then k.datafono_cents end)::integer - r.puesto as cabe
      from public.cobros k
      cross join lateral (
        select coalesce(-sum(m.importe_cents), 0)::integer as puesto, coalesce(bool_or(m.tarjeta_id = p_tarjeta_id), false) as con_esta
          from public.tarjetas_regalo_movimientos m
         where m.cobro_id = k.id and m.importe_cents < 0
      ) r
     where k.id = any(p_cobros) and not r.con_esta
     order by array_position(p_cobros, k.id)
  loop
    v_toca := least(p_importe_cents - v_puesto, c.cabe);
    continue when v_toca <= 0;
    if v_tarjeta.fecha_caducidad < now() then raise exception 'tarjeta_caducada'; end if;
    if v_toca > v_tarjeta.saldo_actual_cents then raise exception 'saldo_insuficiente'; end if;

    insert into public.tarjetas_regalo_movimientos (tarjeta_id, cobro_id, importe_cents) values (p_tarjeta_id, c.id, -v_toca);
    update public.tarjetas_regalo set saldo_actual_cents = saldo_actual_cents - v_toca where id = p_tarjeta_id returning * into v_tarjeta;
    v_puesto := v_puesto + v_toca;
  end loop;

  return v_puesto;
end;
$function$;
comment on function public.pagar_con_tarjeta_regalo(uuid, uuid[], integer) is
  'Paga con una tarjeta regalo los cobros de un ticket y devuelve lo que ha puesto entre todos. Repetirla no gasta dos veces.';
revoke all on function public.pagar_con_tarjeta_regalo(uuid, uuid[], integer) from public, anon;
grant execute on function public.pagar_con_tarjeta_regalo(uuid, uuid[], integer) to authenticated, service_role;

-- 3. Anular -------------------------------------------------------------------------------------------------------

-- Deshace lo que ese cobro movio en cada tarjeta: lo gastado vuelve a su saldo, y la que se vendio se queda a cero.
-- Una tarjeta vendida que ya se ha usado no se puede anular: quedaria algo cobrado con un dinero que se ha devuelto.
-- Al reves que con el stock, si esto falla el cobro no se anula: aqui lo que se perderia es dinero de alguien.
create or replace function public.cobro_anulado_devuelve_regalo()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  m record;
  v_tarjeta public.tarjetas_regalo%rowtype;
begin
  for m in
    select tarjeta_id, sum(importe_cents)::integer as neto
      from public.tarjetas_regalo_movimientos
     where cobro_id = new.id
     group by tarjeta_id
    having sum(importe_cents) <> 0
     order by tarjeta_id
  loop
    select * into v_tarjeta from public.tarjetas_regalo where id = m.tarjeta_id for update;
    if m.neto > 0 and v_tarjeta.saldo_actual_cents < v_tarjeta.saldo_inicial_cents then
      raise exception 'tarjeta_regalo_ya_usada';
    end if;
    update public.tarjetas_regalo set saldo_actual_cents = saldo_actual_cents - m.neto where id = m.tarjeta_id;
    insert into public.tarjetas_regalo_movimientos (tarjeta_id, cobro_id, importe_cents) values (m.tarjeta_id, new.id, -m.neto);
  end loop;
  return null;
end;
$function$;
revoke all on function public.cobro_anulado_devuelve_regalo() from public, anon, authenticated;

drop trigger if exists cobro_anulado_devuelve_regalo on public.cobros;
create trigger cobro_anulado_devuelve_regalo
  after update of estado on public.cobros
  for each row when (old.estado = 'completado' and new.estado <> 'completado')
  execute function public.cobro_anulado_devuelve_regalo();
