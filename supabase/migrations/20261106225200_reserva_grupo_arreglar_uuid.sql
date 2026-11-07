-- La reserva de grupo no ha funcionado nunca: `citas.grupo_id` es uuid y la funcion
-- metia `v_grupo_id::text`. Postgres no convierte texto a uuid solo, asi que la
-- primera linea fallaba con 42804 y la transaccion entera se deshacia. Por eso
-- `reservas_grupo` tiene 0 filas en produccion y nadie ha visto el error: la pantalla
-- solo decia que no se pudo crear. Comprobado con EXPLAIN sobre el mismo INSERT.
--
-- De paso, la regla del parametro: las lineas traen ids de profesional, servicio y
-- clienta, y hasta ahora se insertaban sin mirar de que salon eran.
--
-- La firma no cambia: `create or replace` conserva los grants que ya tiene.
create or replace function public.crear_reserva_grupo_hacia_atras(
  p_nombre text,
  p_hora_fin_objetivo timestamp with time zone,
  p_senal_cents integer,
  p_contacto_nombre text,
  p_contacto_telefono text,
  p_lineas jsonb
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_negocio text;
  v_uid uuid := auth.uid();
  v_grupo_id uuid;
  v_linea jsonb;
  v_dur int;
  v_prof_id uuid;
  v_srv_id uuid;
  v_cli_id uuid;
  v_inicio timestamptz;
  v_fin timestamptz;
  v_orden int := 1;
begin
  select p.negocio_id into v_negocio from profiles p where p.id = v_uid;
  if v_negocio is null then
    return jsonb_build_object('ok', false, 'error', 'No autorizado');
  end if;

  insert into public.reservas_grupo (
    negocio_id,
    nombre,
    hora_fin_objetivo,
    senal_cents,
    contacto_nombre,
    contacto_telefono
  ) values (
    v_negocio,
    p_nombre,
    p_hora_fin_objetivo,
    p_senal_cents,
    p_contacto_nombre,
    p_contacto_telefono
  )
  returning id into v_grupo_id;

  -- Crear citas ancladas hacia atras
  for v_linea in select * from jsonb_array_elements(p_lineas) loop
    v_dur := coalesce((v_linea->>'duracion_min')::int, 45);
    v_prof_id := (v_linea->>'profesional_id')::uuid;
    v_srv_id := (v_linea->>'servicio_id')::uuid;
    v_cli_id := (v_linea->>'cliente_id')::uuid;

    if not exists (select 1 from public.profesionales x where x.id = v_prof_id and x.negocio_id = v_negocio)
       or not exists (select 1 from public.servicios x where x.id = v_srv_id and x.negocio_id = v_negocio)
       or (v_cli_id is not null
           and not exists (select 1 from public.clientes x where x.id = v_cli_id and x.negocio_id = v_negocio)) then
      raise exception 'linea_de_otro_salon';
    end if;

    -- Si se especifica desfase relativo en minutos respecto al fin
    v_fin := coalesce(
      (v_linea->>'fin')::timestamptz,
      p_hora_fin_objetivo - make_interval(mins => coalesce((v_linea->>'desfase_antes_fin_min')::int, 0))
    );
    v_inicio := v_fin - make_interval(mins => v_dur);

    insert into public.citas (
      negocio_id,
      cliente_id,
      servicio_id,
      profesional_id,
      inicio,
      fin,
      estado,
      grupo_id,
      orden_en_grupo,
      notas
    ) values (
      v_negocio,
      v_cli_id,
      v_srv_id,
      v_prof_id,
      v_inicio,
      v_fin,
      'confirmada',
      v_grupo_id,
      v_orden,
      p_nombre || ' (Grupo)'
    );

    v_orden := v_orden + 1;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'grupo_id', v_grupo_id,
    'total_citas', v_orden - 1
  );
end;
$function$;
