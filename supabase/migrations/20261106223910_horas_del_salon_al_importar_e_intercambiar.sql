-- Horas del salon, no de Greenwich.
--
-- Una fecha y una hora sin zona pasadas a timestamptz se leen en la zona de la sesion, que es UTC.
--
--   * importar_citas_csv: un salon que traia su agenda veia las 10:00 a las 11:00 o a las 12:00, segun
--     la epoca del anio. Y el formato HH:MM:SS que anuncia su comentario fallaba: le sumaba otro :00.
--   * responder_intercambio_gestor: el bloqueo de quien libra quedaba desplazado 1 o 2 horas.

CREATE OR REPLACE FUNCTION "public"."importar_citas_csv"("p_negocio_id" "text", "p_filas" "jsonb", "p_canal" "text" DEFAULT 'csv'::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_creadas integer := 0;
  v_errores text[] := '{}';
  v_duplicados integer := 0;
  v_fila json;
  v_fila_idx integer;
  v_cliente_id uuid;
  v_servicio_id uuid;
  v_profesional_id uuid;
  v_cita_id uuid;
  v_fecha_inicio timestamptz;
  v_fecha_fin timestamptz;
  v_duracion_min integer;
  v_cliente_nombre text;
  v_cliente_telefono text;
  v_servicio_nombre text;
  v_profesional_nombre text;
  v_fecha text;
  v_hora text;
  v_precio numeric;
  v_notas text;
begin
  -- Validar negocio
  if (select negocio_id from public.profiles where id = auth.uid()) <> p_negocio_id then
    raise exception 'sin_permisos';
  end if;

  -- Procesar cada fila
  for v_fila_idx in 0 .. jsonb_array_length(p_filas) - 1 loop
    v_fila := p_filas->v_fila_idx;

    -- Extraer campos (con valores por defecto si faltan)
    v_fecha := coalesce((v_fila->>'fecha')::text, '');
    v_hora := coalesce((v_fila->>'hora')::text, '');
    v_cliente_nombre := coalesce((v_fila->>'cliente')::text, '');
    v_cliente_telefono := coalesce((v_fila->>'telefono')::text, '');
    v_servicio_nombre := coalesce((v_fila->>'servicio')::text, '');
    v_profesional_nombre := (v_fila->>'profesional')::text;
    v_precio := coalesce((v_fila->>'precio')::numeric, 0);
    v_notas := (v_fila->>'notas')::text;

    -- Validar campos requeridos
    if v_fecha = '' or v_hora = '' or v_cliente_nombre = '' or v_servicio_nombre = '' then
      v_errores := array_append(v_errores, 'Fila ' || (v_fila_idx + 1) || ': faltan campos requeridos (fecha, hora, cliente o servicio)');
      continue;
    end if;

    -- Parsear fecha/hora (formatos esperados: YYYY-MM-DD y HH:MM o HH:MM:SS)
    begin
      v_fecha_inicio := (v_fecha || ' ' || left(v_hora, 5))::timestamp at time zone public.zona_negocio(p_negocio_id);
    exception when others then
      v_errores := array_append(v_errores, 'Fila ' || (v_fila_idx + 1) || ': fecha/hora inválida (' || v_fecha || ' ' || v_hora || ')');
      continue;
    end;

    -- Buscar servicio por nombre
    select id into v_servicio_id
    from public.servicios
    where negocio_id = p_negocio_id
      and lower(nombre) = lower(v_servicio_nombre)
      and activo = true
    limit 1;

    if v_servicio_id is null then
      v_errores := array_append(v_errores, 'Fila ' || (v_fila_idx + 1) || ': servicio no encontrado "' || v_servicio_nombre || '"');
      continue;
    end if;

    -- Calcular duración y fin
    select duracion_activa_min into v_duracion_min
    from public.servicios
    where id = v_servicio_id;

    if v_duracion_min is null or v_duracion_min <= 0 then
      v_duracion_min := 60; -- default
    end if;

    v_fecha_fin := v_fecha_inicio + (v_duracion_min || ' minutes')::interval;

    -- Buscar profesional por nombre (opcional)
    v_profesional_id := null;
    if v_profesional_nombre is not null and v_profesional_nombre != '' then
      select id into v_profesional_id
      from public.profesionales
      where negocio_id = p_negocio_id
        and lower(nombre) = lower(v_profesional_nombre)
        and activo = true
      limit 1;
    end if;

    -- Buscar o crear cliente por teléfono/email
    v_cliente_id := null;
    if v_cliente_telefono != '' then
      select id into v_cliente_id
      from public.clientes
      where negocio_id = p_negocio_id
        and telefono = v_cliente_telefono
      limit 1;
    end if;

    if v_cliente_id is null then
      -- Crear cliente nuevo
      insert into public.clientes (negocio_id, nombre, telefono, created_at)
      values (p_negocio_id, v_cliente_nombre, v_cliente_telefono, now())
      returning id into v_cliente_id;
    end if;

    -- Verificar duplicado (misma fecha, cliente, servicio)
    if exists (
      select 1 from public.citas
      where negocio_id = p_negocio_id
        and cliente_id = v_cliente_id
        and servicio_id = v_servicio_id
        and inicio = v_fecha_inicio
    ) then
      v_duplicados := v_duplicados + 1;
      continue;
    end if;

    -- Crear cita
    begin
      insert into public.citas (
        negocio_id, cliente_id, servicio_id, profesional_id,
        inicio, fin, estado, canal, notas, created_at
      ) values (
        p_negocio_id, v_cliente_id, v_servicio_id, v_profesional_id,
        v_fecha_inicio, v_fecha_fin, 'confirmada', p_canal, v_notas, now()
      );
      v_creadas := v_creadas + 1;
    exception when others then
      v_errores := array_append(v_errores, 'Fila ' || (v_fila_idx + 1) || ': error al crear cita - ' || SQLERRM);
    end;
  end loop;

  return jsonb_build_object(
    'creadas', v_creadas,
    'duplicados', v_duplicados,
    'errores', v_errores,
    'total', jsonb_array_length(p_filas)
  );
end;
$$;

CREATE OR REPLACE FUNCTION "public"."responder_intercambio_gestor"("p_id" "uuid", "p_aprobar" boolean, "p_nota" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_uid uuid := auth.uid();
  v_negocio text;
  v_role text;
  v_row record;
begin
  if v_uid is null then raise exception 'no_autenticado'; end if;
  select negocio_id, role into v_negocio, v_role from profiles where id = v_uid;
  if v_role not in ('owner','admin') then raise exception 'solo_gestor'; end if;

  select * into v_row from turnos_intercambio where id = p_id and negocio_id = v_negocio;
  if v_row is null then raise exception 'no_encontrado'; end if;
  if v_row.estado <> 'pendiente_gestor' then raise exception 'estado_invalido'; end if;

  -- Update shift trade request state
  update turnos_intercambio
    set estado = case when p_aprobar then 'aprobado' else 'rechazado' end,
        respondido_gestor_at = now(),
        respondido_gestor_por = v_uid,
        nota_rechazo = case when p_aprobar then null else p_nota end
    where id = p_id;

  -- If approved, execute actual shift trade in schedules/citas
  if p_aprobar then
    -- 1. Swap appointments on the solicitante's date (assign to companero)
    update public.citas
       set profesional_id = v_row.companero_id
     where negocio_id = v_negocio
       and profesional_id = v_row.solicitante_id
       and estado in ('pendiente','confirmada')
       and (inicio at time zone public.zona_negocio(v_negocio))::date = v_row.fecha_solicitante;

    -- 2. Swap appointments on the companero's date (assign to solicitante)
    update public.citas
       set profesional_id = v_row.solicitante_id
     where negocio_id = v_negocio
       and profesional_id = v_row.companero_id
       and estado in ('pendiente','confirmada')
       and (inicio at time zone public.zona_negocio(v_negocio))::date = v_row.fecha_companero;

    -- 3. Create blockage for Solicitante on their original day (since they are off)
    insert into public.bloqueos_profesional (negocio_id, profesional_id, inicio, fin, tipo, motivo)
    select v_negocio, v_row.solicitante_id,
           (v_row.fecha_solicitante + h.hora_inicio) at time zone public.zona_negocio(v_negocio),
           (v_row.fecha_solicitante + h.hora_fin) at time zone public.zona_negocio(v_negocio),
           'descanso',
           'Intercambio de turno'
      from public.horarios_profesional h
     where h.profesional_id = v_row.solicitante_id
       and h.dia_semana = extract(dow from v_row.fecha_solicitante)::int;

    -- 4. Create blockage for Compañero on their original day (since they are off)
    insert into public.bloqueos_profesional (negocio_id, profesional_id, inicio, fin, tipo, motivo)
    select v_negocio, v_row.companero_id,
           (v_row.fecha_companero + h.hora_inicio) at time zone public.zona_negocio(v_negocio),
           (v_row.fecha_companero + h.hora_fin) at time zone public.zona_negocio(v_negocio),
           'descanso',
           'Intercambio de turno'
      from public.horarios_profesional h
     where h.profesional_id = v_row.companero_id
       and h.dia_semana = extract(dow from v_row.fecha_companero)::int;
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

notify pgrst, 'reload schema';
