-- Reservas que esperan al salon, y la zona horaria del fichaje.
--
-- Desde 20261106202318 un salon en confirmacion manual recibe las reservas como 'pendiente'. Pero el
-- resto del circuito seguia tratando 'pendiente' como cita hecha:
--
--   * La clienta recibia la confirmacion y el recordatorio antes de que nadie la confirmara.
--   * Pasada la hora, autocompletar_citas la daba por completada y pedia resena.
--   * Avisos no la ensenaba: sin_confirmar son las que la CLIENTA no ha confirmado, no el salon.
--
-- Ahora esperan en por_confirmar. confirmacionTimeout no cancela: marca la reserva como vencida para
-- que el aviso suba de tono. Cancelar sola una reserva sin decirselo a la clienta es peor que dejarla
-- pendiente, y no hay plantilla de WhatsApp aprobada para avisarla.
--
-- jornada_config caia a Europe/Madrid si faltaba control_horario_zona, que es lo normal: un salon de
-- Canarias veia el registro de jornada con una hora de mas. Ahora usa la zona del salon.

-- Una reserva que ha entrado sola y todavia tiene que confirmar el salon.
create or replace function public.espera_al_salon(
  p_negocio_id text, p_estado text, p_canal text, p_deposito_requerido boolean, p_deposito_pagado boolean)
returns boolean
language sql
stable
set search_path to 'public'
as $fn$
  select p_estado = 'pendiente'
     and coalesce(p_canal, '') <> 'manual'
     and not (coalesce(p_deposito_requerido, false) and not coalesce(p_deposito_pagado, false))
     and coalesce((select c.config->>'confirmacionModo' from public.negocio_config c
                    where c.negocio_id = p_negocio_id), 'auto') = 'manual';
$fn$;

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
        and not public.espera_al_salon(c.negocio_id, c.estado, c.canal, c.deposito_requerido, c.deposito_pagado)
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
      and not public.espera_al_salon(c.negocio_id, c.estado, c.canal, c.deposito_requerido, c.deposito_pagado)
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

CREATE OR REPLACE FUNCTION "public"."autocompletar_citas"() RETURNS "jsonb"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  with upd as (
    update public.citas c
      set estado = 'completada', modificado_at = now()
    where c.estado in ('pendiente', 'confirmada')
      and c.fin < now()
      and c.fin > now() - interval '6 hours'
      and coalesce((select (nc.config->>'completarManual')::boolean
                    from public.negocio_config nc where nc.negocio_id = c.negocio_id), false) = false
      and not public.espera_al_salon(c.negocio_id, c.estado, c.canal, c.deposito_requerido, c.deposito_pagado)
    returning c.id
  )
  select jsonb_build_object('ok', true, 'completadas', coalesce(jsonb_agg(id), '[]'::jsonb)) from upd;
$$;

CREATE OR REPLACE FUNCTION "public"."avisos_del_negocio"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_uid       uuid := auth.uid();
  v_negocio   text;
  v_role      text;
  v_es_gestor boolean;
  v_es_demo   boolean;
  v_ahora     timestamptz := now();
  v_en48h     timestamptz := now() + interval '48 hours';
  v_hoy0      timestamptz;
  v_manana0   timestamptz;
  v_zona      text;
  v_espera    integer;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'no_autenticado');
  end if;

  select p.negocio_id, p.role into v_negocio, v_role
    from public.profiles p where p.id = v_uid;

  if v_negocio is null then
    return jsonb_build_object('ok', false, 'error', 'sin_negocio');
  end if;

  v_es_gestor := v_role in ('owner', 'admin');
  v_es_demo   := v_negocio = 'demo_salon_001';

  v_zona := coalesce(
    (select nullif(c.config->>'timezone', '') from public.negocio_config c where c.negocio_id = v_negocio),
    'Europe/Madrid');
  v_hoy0    := date_trunc('day', v_ahora at time zone v_zona) at time zone v_zona;
  v_manana0 := v_hoy0 + interval '1 day';
  v_espera  := coalesce((select (c.config->>'confirmacionTimeout')::int
                           from public.negocio_config c where c.negocio_id = v_negocio), 120);

  return jsonb_build_object(
    'ok', true,
    'negocio_id', v_negocio,
    'es_gestor', v_es_gestor,
    'sin_confirmar', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'inicio', c.inicio, 'cliente_id', c.cliente_id)
                       order by c.inicio)
      from public.citas c
      where c.negocio_id = v_negocio
        and c.estado = 'confirmada'
        and c.confirmada_cliente = false
        and c.oculta_en_calendario = false
        and c.inicio > v_ahora and c.inicio <= v_en48h), '[]'::jsonb),
    'por_confirmar', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id, 'inicio', c.inicio, 'cliente_id', c.cliente_id, 'created_at', c.created_at,
               'vencida', v_espera > 0 and c.created_at < v_ahora - make_interval(mins => v_espera))
             order by c.inicio)
      from public.citas c
      where c.negocio_id = v_negocio
        and c.oculta_en_calendario = false
        and c.inicio > v_ahora
        and public.espera_al_salon(c.negocio_id, c.estado, c.canal, c.deposito_requerido, c.deposito_pagado)), '[]'::jsonb),
    'clientes_cumple', coalesce((
      select jsonb_agg(jsonb_build_object('id', cl.id, 'nombre', cl.nombre, 'fecha_nacimiento', cl.fecha_nacimiento))
      from public.clientes cl
      where cl.negocio_id = v_negocio and cl.fecha_nacimiento is not null), '[]'::jsonb),
    'mensajes_sin_leer', (
      select count(*) from public.conversaciones cv
      where cv.negocio_id = v_negocio and cv.leido_at is null),
    'clientes_fuga', case
      when v_es_gestor and not v_es_demo
        then (select count(*) from public.clientes_en_riesgo_fuga())
      else 0 end,
    'hallazgos', case when v_es_demo then '[]'::jsonb else coalesce((
      select jsonb_agg(to_jsonb(h)) from public.hallazgos_del_negocio(false) h), '[]'::jsonb) end,
    'citas_hoy', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id, 'inicio', c.inicio, 'fin', c.fin,
               'fin_activa', c.fin_activa, 'fin_espera', c.fin_espera,
               'profesional_id', c.profesional_id, 'cliente_id', c.cliente_id,
               'estado', c.estado, 'grupo_id', c.grupo_id, 'servicio_id', c.servicio_id))
      from public.citas c
      where c.negocio_id = v_negocio
        and c.oculta_en_calendario = false
        and c.estado in ('pendiente', 'confirmada')
        and c.inicio >= v_hoy0 and c.inicio < v_manana0), '[]'::jsonb),
    'profesionales', coalesce((
      select jsonb_agg(jsonb_build_object('id', pr.id, 'nombre', pr.nombre, 'categoria', pr.categoria))
      from public.profesionales pr
      where pr.negocio_id = v_negocio and pr.activo = true), '[]'::jsonb),
    'cobros_pendientes', coalesce((
      select jsonb_agg(x) from (
        select jsonb_build_object(
                 'id', c.id, 'inicio', c.inicio,
                 'clienteNombre', coalesce(cl.nombre, 'Cliente'),
                 'servicioNombre', coalesce(s.nombre, 'Servicio'),
                 'precio', coalesce(s.precio, 0)) as x
        from public.citas c
        left join public.clientes cl on cl.id = c.cliente_id
        left join public.servicios s on s.id = c.servicio_id
        where c.negocio_id = v_negocio
          and c.cobrada = false
          and c.oculta_en_calendario = false
          and c.estado in ('confirmada', 'completada', 'finalizada')
          and c.inicio <= v_ahora
        order by c.inicio desc
        limit 15) t), '[]'::jsonb),
    'nombres_clientes', coalesce((
      select jsonb_object_agg(cl.id::text, cl.nombre)
      from public.clientes cl
      where cl.negocio_id = v_negocio
        and cl.id in (
          select c.cliente_id from public.citas c
          where c.negocio_id = v_negocio and c.cliente_id is not null
            and c.oculta_en_calendario = false
            and ((c.estado = 'confirmada' and c.confirmada_cliente = false
                  and c.inicio > v_ahora and c.inicio <= v_en48h)
              or (c.estado in ('pendiente','confirmada')
                  and c.inicio >= v_hoy0 and c.inicio < v_manana0)
              or (c.estado = 'pendiente' and c.inicio > v_ahora)))), '{}'::jsonb),
    'bloqueos', coalesce((
      select jsonb_agg(jsonb_build_object('profesional_id', b.profesional_id, 'inicio', b.inicio, 'fin', b.fin))
      from public.bloqueos_profesional b where b.negocio_id = v_negocio), '[]'::jsonb),
    'horarios', coalesce((
      select jsonb_agg(jsonb_build_object('dia_semana', h.dia_semana, 'abierto', h.abierto,
                                          'apertura', h.apertura, 'cierre', h.cierre))
      from public.negocio_horarios h where h.negocio_id = v_negocio), '[]'::jsonb),
    'horarios_profesional', coalesce((
      select jsonb_agg(jsonb_build_object('profesional_id', hp.profesional_id, 'dia_semana', hp.dia_semana,
                                          'hora_inicio', hp.hora_inicio, 'hora_fin', hp.hora_fin, 'turno', hp.turno))
      from public.horarios_profesional hp
      join public.profesionales pr on pr.id = hp.profesional_id
      where pr.negocio_id = v_negocio), '[]'::jsonb),
    'cierres', coalesce((
      select jsonb_agg(jsonb_build_object('fecha', ci.fecha))
      from public.cierres_negocio ci where ci.negocio_id = v_negocio), '[]'::jsonb),
    'config', coalesce(
      (select c.config from public.negocio_config c where c.negocio_id = v_negocio), '{}'::jsonb)
  );
end;
$$;

CREATE OR REPLACE FUNCTION "public"."jornada_config"() RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select jsonb_build_object(
    'exigir_fichaje', coalesce((c.config->>'control_horario_exigir_fichaje')::boolean, false),
    'bloquear', coalesce((c.config->>'control_horario_bloquear')::boolean, false),
    'jornada_semanal', coalesce((c.config->>'control_horario_jornada_semanal')::numeric, 40),
    'zona', coalesce(nullif(c.config->>'control_horario_zona', ''), public.zona_negocio(p.negocio_id))
  )
  from public.profiles p
  left join public.negocio_config c on c.negocio_id = p.negocio_id
  where p.id = auth.uid();
$$;

revoke all on function public.espera_al_salon(text, text, text, boolean, boolean) from public, anon, authenticated;

notify pgrst, 'reload schema';
