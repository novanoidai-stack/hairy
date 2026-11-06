-- La cola de WhatsApp, tres arreglos (H-2.1, H-BD.4):
--
-- 1. SPAM A CLIENTAS. El 5 nov 2026 se importaron 83 citas de 25 clientas en un salon real y
--    salieron 83 confirmaciones en 2 minutos: cada clienta recibio ~3 seguidas por citas a
--    semanas vista. Igual con una serie o con citas encadenadas: una confirmacion por cita.
--    Ahora sale UNA por clienta y lote: la cola da la mas proxima y al marcarla se marcan
--    las creadas con ella (10 min). El recordatorio de cada cita sigue saliendo.
-- 2. PARAMETRO VACIO. Meta rechaza la plantilla si un parametro va vacio (131008, 29 oct: un
--    salon sin nombre publico). Ahora ningun parametro sale vacio.
-- 3. COSTE. Era el 18,9 % del tiempo de la BD: n8n la llama cada 2 minutos y cada rama
--    recorria citas entera, incluida la demo. Indices parciales y demo fuera desde la base.
--    Las condiciones se reescriben para que casen con el predicado de cada indice.

create index if not exists citas_cola_confirmacion_idx on public.citas (cliente_id, inicio)
  where confirmacion_enviada = false and estado in ('pendiente', 'confirmada')
    and negocio_id <> 'demo_salon_001';
create index if not exists citas_cola_recordatorio_idx on public.citas (inicio)
  where recordatorio_enviado = false and estado in ('pendiente', 'confirmada')
    and negocio_id <> 'demo_salon_001';
create index if not exists citas_cola_senal_idx on public.citas (inicio)
  where estado = 'pendiente' and deposito_requerido = true and deposito_pagado = false
    and senal_enviada is not true and negocio_id <> 'demo_salon_001';
create index if not exists citas_cola_retraso_idx on public.citas (inicio)
  where retraso_aviso_pendiente = true and negocio_id <> 'demo_salon_001';
create index if not exists citas_cola_resena_idx on public.citas (fin)
  where estado = 'completada' and resena_enviada is not true
    and negocio_id <> 'demo_salon_001';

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
    select b.cita_id, b.tipo, b.template, b.inicio, b.prio, b.servicio_id,
           cl.telefono,
           coalesce(nullif(split_part(btrim(coalesce(cl.nombre, '')), ' ', 1), ''), 'cliente') as nombre,
           coalesce(
             nullif(btrim(np.nombre_publico), ''),
             (select nullif(btrim(p.nombre_negocio), '') from public.profiles p
               where p.negocio_id = b.negocio_id and p.role = 'owner'
               order by p.created_at nulls last limit 1),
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
            then (now() at time zone 'Europe/Madrid')::time >= coalesce((nc.config->>'notifNoMolestarInicio')::time, '22:00')
             and (now() at time zone 'Europe/Madrid')::time <  coalesce((nc.config->>'notifNoMolestarFin')::time, '08:00')
          else (now() at time zone 'Europe/Madrid')::time >= coalesce((nc.config->>'notifNoMolestarInicio')::time, '22:00')
            or (now() at time zone 'Europe/Madrid')::time <  coalesce((nc.config->>'notifNoMolestarFin')::time, '08:00')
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
    'fecha', to_char(inicio at time zone 'Europe/Madrid', 'DD/MM'),
    'hora', to_char(inicio at time zone 'Europe/Madrid', 'HH24:MI'),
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

create or replace function public.marcar_notificacion_enviada(p_cita_id uuid, p_tipo text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if p_tipo = 'confirmacion' then
    -- Con la cita se marcan las de la misma clienta creadas a la vez (importacion, serie,
    -- reserva encadenada): la clienta recibe una confirmacion, no una por cita.
    update public.citas c
       set confirmacion_enviada = true
      from public.citas o
     where o.id = p_cita_id
       and c.negocio_id = o.negocio_id
       and c.cliente_id = o.cliente_id
       and c.confirmacion_enviada = false
       and (c.id = o.id
            or abs(extract(epoch from (c.created_at - o.created_at))) <= 600);
  elsif p_tipo = 'recordatorio' then
    update public.citas set recordatorio_enviado = true where id = p_cita_id;
  elsif p_tipo = 'resena' then
    update public.citas set resena_enviada = true where id = p_cita_id;
  elsif p_tipo = 'senal' then
    update public.citas set senal_enviada = true where id = p_cita_id;
  elsif p_tipo = 'retraso' then
    update public.citas set retraso_aviso_pendiente = false where id = p_cita_id;
  else
    raise exception 'Tipo de notificacion no valido: %', p_tipo;
  end if;

  begin
    update public.latido_envios
       set ultimo_en = now(), ultimo_tipo = p_tipo, total = total + 1
     where id;
  exception when others then null;
  end;

  return jsonb_build_object('ok', true, 'cita_id', p_cita_id, 'tipo', p_tipo);
end;
$$;

notify pgrst, 'reload schema';
