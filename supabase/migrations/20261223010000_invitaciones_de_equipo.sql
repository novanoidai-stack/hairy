-- Invitar a alguien del equipo no funcionaba: en vez de entrar en el negocio, le nacia uno propio.
--
-- GoTrue crea la cuenta y DESPUES le apunta `invited_at`. Cuando salta on_auth_user_created todavia es
-- nulo, asi que «si es una invitacion, no crees perfil» no se cumplia nunca: nacia de propietario de un
-- negocio vacio, y el perfil que escribe despues crear-acceso-empleado era un UPDATE que
-- guard_profile_identity_columns deshace en silencio. Nadie lo vio porque en produccion no se habia
-- invitado a nadie. Ahora crear-acceso-empleado lo dice en los datos de la cuenta, que si estan al nacer.
-- Quien se lo ponga a mano en un alta normal solo consigue quedarse sin perfil.
--
-- Su prueba: supabase/tests/invitacion_de_equipo.sql.

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_salon   text := nullif(btrim(new.raw_user_meta_data->>'salon'), '');
  v_cp      text := nullif(btrim(new.raw_user_meta_data->>'codigo_postal'), '');
  v_negocio text;
begin
  -- INVITACION DE EMPLEADO: aqui no se crea perfil. Lo crea despues la edge
  -- crear-acceso-empleado, con el negocio_id y el plan HEREDADOS del salon que
  -- invita. Si lo insertaramos nosotros, ese upsert pasaria a ser un UPDATE y
  -- guard_profile_identity_columns le revertiria negocio_id, role y plan EN
  -- SILENCIO (revierte tambien para service_role: solo lo salta identity_ctx),
  -- dejando al trabajador con un salon propio y una prueba que no le tocan.
  --
  -- La marca viaja en los datos de la cuenta: GoTrue apunta `invited_at` DESPUES de crearla, asi que
  -- aqui todavia es nulo y mirarlo solo no servia de nada.
  if new.invited_at is not null or new.raw_user_meta_data ? 'invitado_al_equipo' then
    return new;
  end if;

  v_negocio := public.generar_negocio_id_unico(v_salon, v_cp, new.id);

  insert into public.profiles (
    id, email, nombre, apellido, codigo_postal, nombre_negocio, negocio_id,
    phone, role, plan, suscripcion_estado, trial_ends_at
  )
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(
      nullif(btrim(new.raw_user_meta_data->>'nombre'), ''),
      nullif(btrim(new.raw_user_meta_data->>'name'), ''),
      nullif(btrim(new.raw_user_meta_data->>'full_name'), ''),
      nullif(btrim(split_part(coalesce(new.email, ''), '@', 1)), ''),
      'Usuario'
    ),
    nullif(btrim(new.raw_user_meta_data->>'apellido'), ''),
    v_cp,
    v_salon,
    v_negocio,
    nullif(btrim(new.raw_user_meta_data->>'telefono'), ''),
    'owner',
    -- ANTES: 'esencial'. La prueba ahora nace en el plan completo.
    'estudio',
    'prueba',
    now() + interval '30 days'
  )
  on conflict (id) do nothing;
  return new;
end;
$function$;

-- Los motivos por los que no se puede invitar a alguien se leen tal cual en la pantalla: iban sin acentos.
-- Solo cambian los textos. El programa les pasa local(), que en una barberia dice «barbería».

CREATE OR REPLACE FUNCTION public.evaluar_alta_de_acceso(p_negocio_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_titular   uuid;
  v_plan      text;
  v_ia        text;
  v_estado    text;
  v_modo      text;
  v_cuentas   int;
  v_max       int;
  v_motivo    text := null;
  v_detalle   text := null;
begin
  if p_negocio_id is null or btrim(p_negocio_id) = '' then
    return jsonb_build_object('ok', false, 'motivo', 'sin_negocio',
      'detalle', 'Esta cuenta no tiene un salón asignado.');
  end if;

  v_titular := public.titular_del_negocio(p_negocio_id);
  select p.plan, p.ia_nivel, p.suscripcion_estado
    into v_plan, v_ia, v_estado
    from public.profiles p where p.id = v_titular;

  v_plan    := coalesce(v_plan, 'free');
  v_ia      := coalesce(v_ia, 'ninguna');
  v_modo    := coalesce((select sa.modo from public.salon_acceso sa where sa.negocio_id = p_negocio_id), 'individual');
  v_cuentas := public.cuentas_de_acceso(p_negocio_id);
  v_max     := public.limite_negocio(p_negocio_id, 'cuentas');

  if p_negocio_id = 'demo_salon_001' then
    v_motivo  := 'demo_no_permitido';
    v_detalle := 'La demo es un escaparate compartido: ahí no se crean accesos reales.';

  elsif v_modo = 'compartido' then
    v_motivo  := 'modo_compartido';
    v_detalle := 'Este salón entra con un solo correo y elige quién es al abrir. '
              || 'Mientras siga así no se invitan cuentas: añade a la persona como ficha en '
              || 'Equipo y saldrá en el selector. Si quieres que entre con su propio correo, '
              || 'cambia antes el modo a «cada uno con su correo».';

  elsif v_plan = 'free' then
    v_motivo  := 'plan_sin_equipo';
    v_detalle := 'Dar acceso al equipo entra en los planes Esencial y Estudio. '
              || 'Con la prueba agotada no se pueden crear cuentas nuevas.';

  elsif v_estado in ('caducada', 'cancelada') then
    v_motivo  := 'suscripcion_inactiva';
    v_detalle := 'La suscripción de este salón no está activa.';

  elsif v_cuentas >= v_max then
    v_motivo  := 'limite_cuentas';
    v_detalle := format('Este salón tiene %s cuentas de acceso y el tope está en %s.', v_cuentas, v_max);
  end if;

  return jsonb_build_object(
    'ok',                 v_motivo is null,
    'motivo',             v_motivo,
    'detalle',            v_detalle,
    'plan',               v_plan,
    'ia_nivel',           v_ia,
    'suscripcion_estado', v_estado,
    'modo',               v_modo,
    'cuentas',            v_cuentas,
    'max_cuentas',        v_max,
    'titular_id',         v_titular
  );
end;
$function$;
