-- La demo envejecia por donde resembrar_demo() no llega. La agenda se renueva cada dos horas, pero
-- la lista de espera decia «126 dias esperando», los mensajes y las resenas eran de agosto, la caja
-- llevaba abierta desde el 8 de noviembre con 300 cobros, Navidad caia en 26 y —lo peor— todas las
-- citas desde agosto eran de seis personas: 208 visitas de una sola clienta y 271 fichas «dormidas».
-- Es el escaparate: quien la abre ve un programa abandonado.
--
-- Va aparte y no dentro de resembrar_demo (419 lineas): esto no toca el dia de hoy, solo lo que ya
-- paso. Se puede ejecutar las veces que se quiera; si no hay nada viejo, no cambia nada.
begin;

create or replace function public.refrescar_demo()
returns text
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  c_negocio constant text := 'demo_salon_001';
  v_hoy     date := (now() at time zone 'Europe/Madrid')::date;
  v_ini_hoy timestamptz := v_hoy::timestamp at time zone 'Europe/Madrid';
  v_protas  uuid[];
  v_visita  record;
  v_nueva   uuid;
  v_repartidas int := 0;
  v_sesion  public.sesiones_caja%rowtype;
  v_dia     record;
  v_id      uuid;
  v_teorico int;
  v_baile   int;
  v_cajas   int := 0;
begin
  -- 1. Lo que lleva fecha de alta: cada fila vuelve a tener entre 0 y N dias. Por filas y no con un
  --    desplazamiento comun porque los visitantes tambien escriben aqui, y su fila de hoy haria creer
  --    que todo esta al dia.
  update public.lista_espera l
     set created_at = l.created_at + d.salto,
         avisado_at = l.avisado_at + d.salto,
         desde = l.desde + d.dias, hasta = l.hasta + d.dias
    from (select id, dias, make_interval(days => dias) salto
            from (select id, 6 * ceil(extract(epoch from now() - interval '6 days' - created_at) / 518400)::int dias
                    from public.lista_espera where negocio_id = c_negocio and created_at < now() - interval '6 days') x) d
   where l.id = d.id;

  update public.resenas r
     set created_at = r.created_at + make_interval(days => 35 * ceil(extract(epoch from now() - interval '35 days' - r.created_at) / 3024000)::int)
   where r.negocio_id = c_negocio and r.created_at < now() - interval '35 days';

  with viejas as (
    select id, make_interval(days => 5 * ceil(extract(epoch from now() - interval '5 days' - ultimo_mensaje_at) / 432000)::int) salto
      from public.conversaciones where negocio_id = c_negocio and ultimo_mensaje_at < now() - interval '5 days'
  ), hilos as (
    update public.conversaciones c
       set created_at = c.created_at + v.salto, ultimo_mensaje_at = c.ultimo_mensaje_at + v.salto, leido_at = c.leido_at + v.salto
      from viejas v where v.id = c.id
  )
  update public.mensajes_conversacion m set created_at = m.created_at + v.salto
    from viejas v where v.id = m.conversacion_id;

  with viejas as (
    select id, make_interval(days => 45 * ceil(extract(epoch from now() - interval '45 days' - created_at) / 3888000)::int) salto
      from public.campanas where negocio_id = c_negocio and created_at < now() - interval '45 days'
  ), camp as (
    update public.campanas c
       set created_at = c.created_at + v.salto, encolada_en = c.encolada_en + v.salto,
           estado = case when c.estado = 'encolada' then 'enviada' else c.estado end
      from viejas v where v.id = c.id
  )
  update public.campana_destinatarios d
     set created_at = d.created_at + v.salto, enviado_en = d.enviado_en + v.salto
    from viejas v where v.id = d.campana_id;

  update public.presupuestos p
     set created_at = p.created_at + d.salto, modificado_at = p.modificado_at + d.salto,
         enviado_email_at = p.enviado_email_at + d.salto, enviado_whatsapp_at = p.enviado_whatsapp_at + d.salto,
         aceptado_at = p.aceptado_at + d.salto, valido_hasta = p.valido_hasta + d.dias
    from (select id, dias, make_interval(days => dias) salto
            from (select id, 21 * ceil(extract(epoch from now() - interval '21 days' - created_at) / 1814400)::int dias
                    from public.presupuestos where negocio_id = c_negocio and created_at < now() - interval '21 days') x) d
   where p.id = d.id;

  update public.gastos g
     set fecha = g.fecha + make_interval(days => 28 * ceil(extract(epoch from now() - interval '28 days' - g.fecha) / 2419200)::int)
   where g.negocio_id = c_negocio and g.fecha < now() - interval '28 days';

  -- 2. Los festivos que vienen, con su fecha buena.
  delete from public.cierres_negocio
   where negocio_id = c_negocio
     and (fecha < v_hoy - 30
          or (motivo in ('Nochebuena', 'Navidad', 'Año Nuevo', 'Reyes') and to_char(fecha, 'MM-DD') || motivo not in ('12-25Navidad', '01-01Año Nuevo', '01-06Reyes')));
  insert into public.cierres_negocio (negocio_id, fecha, motivo)
  select c_negocio, f.fecha, f.motivo
    from (select make_date(a, m, d) fecha, t motivo
            from generate_series(extract(year from v_hoy)::int, extract(year from v_hoy)::int + 1) a,
                 (values (12, 25, 'Navidad'), (1, 1, 'Año Nuevo'), (1, 6, 'Reyes')) x(m, d, t)) f
   where f.fecha between v_hoy and v_hoy + 200
     and not exists (select 1 from public.cierres_negocio c where c.negocio_id = c_negocio and c.fecha = f.fecha);

  -- 3. Las visitas pasadas, repartidas entre toda la cartera. A cada protagonista le queda una al mes;
  --    el resto pasa a quien suele hacerse ese servicio y hace mas que no viene. Una de cada cinco
  --    fichas se queda sin visitas: en un salon de verdad tambien hay quien deja de venir.
  select array_agg(id) into v_protas from public.clientes
   where negocio_id = c_negocio
     and nombre in ('Carmen Ruiz', 'Elena Martínez', 'Lucía Blanco', 'Sara Domínguez', 'Javier López', 'Pablo Navarro', 'Marcos Sanz', 'Hugo Morales');

  create temp table _costumbre on commit drop as
    select distinct on (c.cliente_id) c.cliente_id, c.servicio_id,
           (select max(u.inicio) from public.citas u where u.cliente_id = c.cliente_id and u.inicio < v_ini_hoy) ultima
      from public.citas c join public.clientes cl on cl.id = c.cliente_id
     where c.negocio_id = c_negocio and c.servicio_id is not null and c.cliente_id <> all (v_protas)
       and cl.bloqueado is not true
       and ('x' || substr(md5(cl.id::text), 1, 4))::bit(16)::int % 100 >= 20
     group by c.cliente_id, c.servicio_id
     order by c.cliente_id, count(*) desc, c.servicio_id;

  for v_visita in
    select coalesce(c.grupo_id, c.id) clave, c.cliente_id, min(c.inicio) inicio,
           (array_agg(c.servicio_id order by c.inicio desc))[1] servicio_id
      from public.citas c
     where c.negocio_id = c_negocio and c.cliente_id = any (v_protas)
       and c.inicio < v_ini_hoy and c.inicio >= v_ini_hoy - interval '150 days'
     group by 1, 2 order by 3
  loop
    continue when not exists (
      select 1 from public.citas c
       where c.negocio_id = c_negocio and c.cliente_id = v_visita.cliente_id and c.estado <> 'cancelada'
         and coalesce(c.grupo_id, c.id) <> v_visita.clave
         and c.inicio < v_visita.inicio and c.inicio > v_visita.inicio - interval '30 days');

    select k.cliente_id into v_nueva from _costumbre k
     where k.servicio_id = v_visita.servicio_id and k.ultima < v_visita.inicio - interval '10 days'
     order by k.ultima limit 1;
    continue when v_nueva is null;

    update public.citas set cliente_id = v_nueva
     where negocio_id = c_negocio and cliente_id = v_visita.cliente_id and coalesce(grupo_id, id) = v_visita.clave;
    update public.cobros b set cliente_id = v_nueva
      from public.citas c
     where b.cita_id = c.id and b.negocio_id = c_negocio and c.cliente_id = v_nueva and coalesce(c.grupo_id, c.id) = v_visita.clave;
    update _costumbre set ultima = v_visita.inicio where cliente_id = v_nueva;
    v_repartidas := v_repartidas + 1;
  end loop;
  drop table _costumbre;

  -- 4. La caja se cierra cada dia. La abierta se parte: un cierre por cada dia que ya paso, y la que
  --    queda abierta es la de hoy.
  select * into v_sesion from public.sesiones_caja where negocio_id = c_negocio and estado = 'abierta' limit 1 for update;
  if found and v_sesion.abierta_at < v_ini_hoy then
    for v_dia in
      select (cobrado_at at time zone 'Europe/Madrid')::date dia,
             coalesce(sum(efectivo_cents), 0)::int efe, coalesce(sum(datafono_cents), 0)::int dat,
             coalesce(sum(online_cents), 0)::int onl, coalesce(sum(bizum_cents), 0)::int biz, coalesce(sum(propina_cents), 0)::int pro
        from public.cobros
       where negocio_id = c_negocio and sesion_caja_id = v_sesion.id and estado = 'completado' and cobrado_at < v_ini_hoy
       group by 1 order by 1
    loop
      v_teorico := v_sesion.fondo_inicial_cents + v_dia.efe;
      -- Casi siempre cuadra; de vez en cuando faltan o sobran unas monedas, como en cualquier caja.
      v_baile := (array[0, 0, 0, -50, 0, 0, 100, 0, 0, -120])[1 + extract(doy from v_dia.dia)::int % 10];
      insert into public.sesiones_caja
        (negocio_id, numero_z, ejercicio, abierta_at, cerrada_at, estado, fondo_inicial_cents,
         contado_efectivo_cents, contado_datafono_cents, contado_bizum_cents,
         teorico_efectivo_cents, teorico_datafono_cents, teorico_online_cents, teorico_bizum_cents,
         teorico_propinas_cents, teorico_gastos_cents, teorico_movimientos_cents, descuadre_cents)
      select c_negocio, coalesce(max(s.numero_z), 0) + 1, extract(year from v_dia.dia)::int,
             (v_dia.dia + time '08:50') at time zone 'Europe/Madrid', (v_dia.dia + time '20:10') at time zone 'Europe/Madrid',
             'cerrada', v_sesion.fondo_inicial_cents,
             v_teorico + v_baile, v_dia.dat, v_dia.biz, v_teorico, v_dia.dat, v_dia.onl, v_dia.biz, v_dia.pro, 0, 0, v_baile
        from public.sesiones_caja s
       where s.negocio_id = c_negocio and s.ejercicio = extract(year from v_dia.dia)::int
      returning id into v_id;
      update public.cobros set sesion_caja_id = v_id
       where negocio_id = c_negocio and sesion_caja_id = v_sesion.id and (cobrado_at at time zone 'Europe/Madrid')::date = v_dia.dia;
      v_cajas := v_cajas + 1;
    end loop;
    update public.sesiones_caja
       set abierta_at = least(now(), (v_hoy + time '08:50') at time zone 'Europe/Madrid'), ejercicio = extract(year from v_hoy)::int
     where id = v_sesion.id;
  end if;

  return format('demo refrescada: %s visitas repartidas, %s cajas cerradas', v_repartidas, v_cajas);
end;
$function$;

-- Solo la llama el cron.
revoke all on function public.refrescar_demo() from public, anon, authenticated;

select cron.schedule('resembrar-demo', '0 */2 * * *', $cron$select public.resembrar_demo(); select public.refrescar_demo();$cron$);

commit;
