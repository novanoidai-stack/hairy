-- Fase B, frente Clientes.
--
-- 1. cartera_clientes(): la lista de clientas calculada en la BD. Hasta ahora el navegador bajaba
--    todas las citas del salon (PostgREST corta en 1.000 filas, asi que las cuentas salian cortas) y
--    los cobros, que por RLS el equipo solo ve en parte. Devuelve jsonb y no una tabla porque
--    max_rows tambien corta los SETOF.
-- 2. cliente_contactos: apunta cuando el salon le ha escrito a una clienta. Sin esto la cola de
--    "a quien escribir hoy" no bajaba nunca y el dueno no podia saber si escribir sirve de algo.
-- 3. clientes.como_nos_conocio: de donde vienen las clientas.
-- 4. Las campanas respetan el consentimiento comercial retirado.
-- 5. La ultima visita de quien lleva menos de 3 citas en Mecha se mantiene al dia.
--
-- La app funciona sin esta migracion (lib/datos/cartera.ts y contactos.ts tienen camino de respaldo)
-- y la aprovecha sola en cuanto se aplica. Se puede aplicar antes o despues del despliegue.

-- ---------------------------------------------------------------------------
-- Parchea el cuerpo DESPLEGADO de una funcion y falla si no encuentra el texto.
-- Reescribirlas enteras de memoria es como se cuelan las diferencias entre el repo y produccion.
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

-- ---------------------------------------------------------------------------
-- 2. Contactos
-- ---------------------------------------------------------------------------
create table if not exists public.cliente_contactos (
  id uuid primary key default gen_random_uuid(),
  negocio_id text not null,
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  motivo text not null check (motivo in ('le_toca', 'se_va', 'nueva', 'cumple', 'hueco', 'campana', 'otro')),
  canal text not null check (canal in ('whatsapp', 'llamada', 'email', 'en_persona', 'ninguno')),
  nota text,
  -- Hasta cuando no volver a proponerla. canal = 'ninguno' significa "ahora no".
  posponer_hasta date,
  creado_por uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create index if not exists cliente_contactos_negocio_fecha_idx on public.cliente_contactos (negocio_id, created_at desc);
create index if not exists cliente_contactos_cliente_idx on public.cliente_contactos (cliente_id);

alter table public.cliente_contactos enable row level security;

-- Sin UPDATE a proposito: lo que se ha apuntado no se reescribe, se borra o se apunta otro.
revoke all on public.cliente_contactos from public, anon, authenticated;
grant select, insert, delete on public.cliente_contactos to authenticated;
grant all on public.cliente_contactos to service_role;

create policy cliente_contactos_select on public.cliente_contactos
  for select to authenticated
  using (negocio_id = (select public.my_negocio_id_text()));

create policy cliente_contactos_insert on public.cliente_contactos
  for insert to authenticated
  with check (negocio_id = (select public.my_negocio_id_text()) and not (select public.is_shared_demo_visitor()));

create policy cliente_contactos_delete on public.cliente_contactos
  for delete to authenticated
  using (negocio_id = (select public.my_negocio_id_text()) and not (select public.is_shared_demo_visitor()));

create trigger trg_gate_suscripcion_exige_acceso
  before insert or delete or update on public.cliente_contactos
  for each statement execute function public.exige_negocio_con_acceso();

comment on table public.cliente_contactos is
  'Cuando el salon ha escrito o llamado a una clienta. Alimenta la cola "Para hoy" de Clientes y dice si escribir sirve.';

-- Una tabla con datos de una clienta entra en la baja del salon, en la supresion, en la exportacion
-- y en la fusion de duplicadas.
select pg_temp.parchear('public.baja_salon_clasificacion()',
  $t$('chispa_memoria', 'borrar', false),$t$,
  $t$('chispa_memoria', 'borrar', false),
    ('cliente_contactos', 'borrar', true),$t$);

select pg_temp.parchear('public.anonimizar_cliente_datos(text, uuid)',
  $t$delete from cumpleanos_avisos where cliente_id = p_cliente_id and negocio_id = p_negocio_id;$t$,
  $t$delete from cliente_contactos where cliente_id = p_cliente_id and negocio_id = p_negocio_id;
  delete from cumpleanos_avisos where cliente_id = p_cliente_id and negocio_id = p_negocio_id;$t$);

select pg_temp.parchear('public.exportar_datos_cliente(uuid)',
  $t$'bonos', coalesce((select jsonb_agg(to_jsonb(b)) from bonos b where b.cliente_id = p_cliente_id and b.negocio_id = v_negocio_id), '[]'::jsonb),$t$,
  $t$'contactos', coalesce((select jsonb_agg(to_jsonb(k)) from cliente_contactos k where k.cliente_id = p_cliente_id and k.negocio_id = v_negocio_id), '[]'::jsonb),
    'bonos', coalesce((select jsonb_agg(to_jsonb(b)) from bonos b where b.cliente_id = p_cliente_id and b.negocio_id = v_negocio_id), '[]'::jsonb),$t$);

select pg_temp.parchear('public.fusionar_clientes(uuid, uuid)',
  $t$update public.recompensas_canjeadas set cliente_id = p_maestro where cliente_id = p_duplicado;$t$,
  $t$update public.recompensas_canjeadas set cliente_id = p_maestro where cliente_id = p_duplicado;
  update public.cliente_contactos     set cliente_id = p_maestro where cliente_id = p_duplicado;$t$);

-- ---------------------------------------------------------------------------
-- 3. De donde vienen
-- ---------------------------------------------------------------------------
alter table public.clientes add column if not exists como_nos_conocio text
  check (como_nos_conocio is null or como_nos_conocio in ('recomendacion', 'instagram', 'google', 'paso', 'portal', 'otro'));

select pg_temp.parchear('public.limpiar_clientas_y_citas(text, uuid)',
  $t$sensibilidades_cuero = null, canal_preferido = null, idioma = null,$t$,
  $t$sensibilidades_cuero = null, canal_preferido = null, idioma = null, como_nos_conocio = null,$t$);

-- ---------------------------------------------------------------------------
-- 1. La cartera
-- ---------------------------------------------------------------------------
create or replace function public.cartera_clientes()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  -- El negocio sale de la sesion: no se acepta por parametro.
  v_negocio text := public.my_negocio_id_text();
  v_tz text;
begin
  if v_negocio is null then
    raise exception 'no_profile';
  end if;

  select coalesce(nullif(c.config->>'timezone', ''), 'Europe/Madrid') into v_tz
    from public.negocio_config c where c.negocio_id = v_negocio;
  v_tz := coalesce(v_tz, 'Europe/Madrid');

  -- Misma definicion que agregarCartera() en lib/clientes/cartera.ts. Si cambia aqui, cambia alli.
  return (
    with suyas as (
      select c.id, c.cliente_id, c.inicio, c.estado, c.servicio_id, c.profesional_id, c.modificado_at, c.updated_at
        from public.citas c
       where c.negocio_id = v_negocio and c.cliente_id is not null
    ),
    hechas as (
      -- Un dia con varias citas es una visita.
      select cliente_id, count(distinct (inicio at time zone v_tz)::date)::int as visitas,
             max(inicio) as ultima, min(inicio) as primera
        from suyas where estado = 'completada' group by cliente_id
    ),
    ultima as (
      select distinct on (cliente_id) cliente_id, servicio_id, profesional_id
        from suyas where estado = 'completada' order by cliente_id, inicio desc
    ),
    habitual_servicio as (
      select distinct on (cliente_id) cliente_id, servicio_id
        from (select cliente_id, servicio_id, count(*) as n from suyas
               where estado = 'completada' and servicio_id is not null group by 1, 2) x
       order by cliente_id, n desc, servicio_id
    ),
    habitual_profesional as (
      select distinct on (cliente_id) cliente_id, profesional_id
        from (select cliente_id, profesional_id, count(*) as n from suyas
               where estado = 'completada' and profesional_id is not null group by 1, 2) x
       order by cliente_id, n desc, profesional_id
    ),
    proxima as (
      select distinct on (cliente_id) cliente_id, id, inicio, servicio_id, profesional_id
        from suyas where estado in ('pendiente', 'confirmada') and inicio > now()
       order by cliente_id, inicio
    ),
    fallos as (
      select cliente_id,
             count(*) filter (where estado = 'no_presentada')::int as no_shows,
             count(*) filter (where estado = 'cancelada'
               and coalesce(modificado_at, updated_at) between inicio - interval '24 hours' and inicio + interval '24 hours')::int as tardias
        from suyas where estado in ('no_presentada', 'cancelada') group by cliente_id
    ),
    dinero as (
      -- total_cents ya incluye la propina: lo que gasta en el salon es sin ella.
      select co.cliente_id, sum(co.total_cents - coalesce(co.propina_cents, 0))::bigint as gasto, count(*)::int as tickets
        from public.cobros co
       where co.negocio_id = v_negocio and co.cliente_id is not null and co.estado = 'completado'
       group by co.cliente_id
    ),
    bonos_vivos as (
      select b.cliente_id, sum(b.sesiones_disponibles)::int as sesiones
        from public.bonos b where b.negocio_id = v_negocio and b.estado = 'activo' group by b.cliente_id
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', cl.id,
      'nombre', cl.nombre,
      'telefono', cl.telefono,
      'email', cl.email,
      'fecha_nacimiento', cl.fecha_nacimiento,
      'alergias', cl.alergias,
      'etiquetas', coalesce(to_jsonb(cl.etiquetas), '[]'::jsonb),
      'bloqueado', cl.bloqueado,
      'frecuencia_dias', cl.frecuencia_dias,
      'creado_en', cl.created_at,
      -- Las fichas importadas traen su historia en estas columnas: manda lo que sea mayor.
      'visitas', greatest(coalesce(cl.total_visitas, 0), coalesce(h.visitas, 0)),
      'primera_visita', least(cl.primera_visita, (h.primera at time zone v_tz)::date),
      'ultima_visita', greatest(cl.ultima_visita, (h.ultima at time zone v_tz)::date),
      'ultimo_servicio_id', u.servicio_id,
      'ultimo_profesional_id', u.profesional_id,
      'servicio_habitual_id', hs.servicio_id,
      'profesional_habitual_id', hp.profesional_id,
      'proxima_cita_id', p.id,
      'proxima_inicio', p.inicio,
      'proxima_servicio_id', p.servicio_id,
      'proxima_profesional_id', p.profesional_id,
      'gasto_cents', coalesce(d.gasto, 0),
      'tickets', coalesce(d.tickets, 0),
      'ticket_medio_cents', case
        when d.tickets > 0 then round(d.gasto::numeric / d.tickets)
        when cl.ticket_medio > 0 then round(cl.ticket_medio * 100)
      end,
      'no_shows', coalesce(f.no_shows, 0),
      'cancelaciones_tardias', coalesce(f.tardias, 0),
      'bono_sesiones', coalesce(b.sesiones, 0)
    ) order by cl.nombre), '[]'::jsonb)
    from public.clientes cl
    left join hechas h on h.cliente_id = cl.id
    left join ultima u on u.cliente_id = cl.id
    left join habitual_servicio hs on hs.cliente_id = cl.id
    left join habitual_profesional hp on hp.cliente_id = cl.id
    left join proxima p on p.cliente_id = cl.id
    left join fallos f on f.cliente_id = cl.id
    left join dinero d on d.cliente_id = cl.id
    left join bonos_vivos b on b.cliente_id = cl.id
    where cl.negocio_id = v_negocio
  );
end;
$$;

revoke all on function public.cartera_clientes() from public, anon;
grant execute on function public.cartera_clientes() to authenticated;

comment on function public.cartera_clientes() is
  'La cartera calculada para la pantalla Clientes. Sin parametros: el salon sale de la sesion. Definer para que todo el equipo vea el mismo gasto: cobros tiene RLS por profesional y solo se expone el agregado.';

-- ---------------------------------------------------------------------------
-- 4. Consentimiento comercial en las campanas
-- ---------------------------------------------------------------------------
-- Si su ultimo registro de comunicaciones comerciales esta retirado, no se le manda nada. El
-- interruptor de la ficha lo guardaba y las campanas no lo miraban. Quien no tiene ningun registro
-- sigue dentro, como hasta ahora: exigir consentimiento expreso a todas es decision de Carlos.
select pg_temp.parchear('public._campana_audiencia(text, text, jsonb)',
  $t$and (p_seg->>'inactividad_dias' is null$t$,
  $t$and coalesce((
          select not (cc.aceptado and not coalesce(cc.revocado, false))
            from public.consentimientos_cliente cc
           where cc.cliente_id = c.id and cc.tipo = 'comunicaciones_comerciales'
           order by cc.fecha desc limit 1), false) = false
    and (p_seg->>'inactividad_dias' is null$t$);

-- ---------------------------------------------------------------------------
-- 4b. "Se van" dice lo mismo en la campana, la agenda y la lista
-- ---------------------------------------------------------------------------
-- La campana lleva a la lista filtrada por "Se van", que tiene tope: pasado tres veces su ritmo
-- ya no se esta yendo, se ha ido. Sin tope contaba 201 de 281 en la demo, un numero que no invita a
-- nada. Y menos de 2 dias de media no es un ritmo: es la ficha generica de "sin cita".
-- Definicion en lib/clientes/cartera.ts (FACTOR_SE_VA, FACTOR_DORMIDA, ritmoFiable).
select pg_temp.parchear('public.clientes_en_riesgo_fuga()',
  $t$and cl.frecuencia_dias is not null$t$,
  $t$and cl.frecuencia_dias >= 2$t$);

select pg_temp.parchear('public.clientes_en_riesgo_fuga()',
  $t$and (current_date - cl.ultima_visita) > (cl.frecuencia_dias * 1.4)$t$,
  $t$and (current_date - cl.ultima_visita) > (cl.frecuencia_dias * 1.4)
    and (current_date - cl.ultima_visita) <= (cl.frecuencia_dias * 3)$t$);

-- ---------------------------------------------------------------------------
-- 5. Agregados al dia
-- ---------------------------------------------------------------------------
-- El job solo recalculaba a quien lleva 3 citas o mas en Mecha. Una clienta importada que viene una
-- vez seguia con su fecha antigua y las campanas a "dormidas" le escribian a quien vino ayer. Y a
-- quien pasaba de 3 citas se le machacaban las visitas importadas por las de Mecha.
select pg_temp.parchear('public.procesar_alertas_fuga()',
  $t$set total_visitas = a.total_visitas,$t$,
  $t$set total_visitas = greatest(cl.total_visitas, a.total_visitas),$t$);

select pg_temp.parchear('public.procesar_alertas_fuga()',
  $t$and (cl.total_visitas is distinct from a.total_visitas$t$,
  $t$and (cl.total_visitas < a.total_visitas$t$);

select pg_temp.parchear('public.procesar_alertas_fuga()',
  $t$get diagnostics v_procesados = row_count;$t$,
  $t$get diagnostics v_procesados = row_count;

  update public.clientes cl
  set ultima_visita = greatest(cl.ultima_visita, a.ultima),
      total_visitas = greatest(cl.total_visitas, a.n)
  from (
    select c.cliente_id, max(c.inicio)::date as ultima, count(*)::int as n
    from public.citas c
    where c.estado = 'completada' and c.cliente_id is not null
    group by c.cliente_id
    having count(*) < 3
  ) a
  where cl.id = a.cliente_id
    and (cl.ultima_visita is null or cl.ultima_visita < a.ultima or cl.total_visitas < a.n);$t$);

notify pgrst, 'reload schema';
