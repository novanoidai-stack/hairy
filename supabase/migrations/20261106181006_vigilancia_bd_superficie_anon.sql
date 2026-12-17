-- La superficie anonima, vigilada. Sin esto, cerrar 153 funciones a mano dura hasta la
-- siguiente migracion que olvide el revoke: es lo que paso con exige_mi_negocio, cuyo
-- comentario prometia que ninguna funcion suya estaba concedida a anon mientras 14 lo
-- estaban. Tres invariantes:
--   A. Ninguna SECURITY DEFINER ejecutable por anon fuera de la lista blanca.
--   B. Ninguna ejecutable por anon se apoya en exige_mi_negocio (deja pasar el uid nulo).
--   C. Ninguna politica permisiva con USING/WITH CHECK (true) para anon o authenticated
--      (H-3.2: 19 tablas abiertas a cualquier registrado).
-- Una RPC publica nueva se anade AQUI a proposito: que se vea en el diff.

create or replace function public.vigilancia_bd_superficie_anon()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
declare
  hallazgos jsonb := '[]'::jsonb;
  rec record;
  v_publicas text[] := array[
    'portal_info', 'portal_dias_disponibles', 'portal_dias_disponibles_cadena',
    'disponibilidad_publica', 'disponibilidad_publica_cadena', 'sugerencias_portal',
    'crear_cita_publica', 'crear_cita_publica_cadena', 'crear_cita_publica_grupo',
    'lista_espera_unirse_publica', 'resenas_publicas', 'resenas_por_profesional',
    'crear_resena_publica',
    'cita_publica', 'cancelar_cita_publica', 'modificar_cita_publica',
    'confirmar_cita_oferta', 'responder_propuesta_cambio', 'actualizar_consentimiento_ia',
    'pago_info_publica', 'completar_datos_pago_publico', 'presupuesto_publico',
    'aceptar_presupuesto_publico', 'presupuesto_enviar_mensaje_publico',
    'negocio_contacto_publico', 'enviar_mensaje_contacto_publico', 'crear_solicitud_publica',
    'horas_llamada_ocupadas', 'buscar_salones_publico', 'ciudades_directorio_publico',
    'ciudades_externas_publico', 'salon_directorio_publico', 'salones_externos_publico',
    'registrar_error_cliente',
    'is_shared_demo_visitor', 'is_staff', 'is_team_member', 'my_app_role', 'my_negocio_id',
    'my_negocio_id_text', 'acceso_salon_estado', 'jornada_config', 'demo_visits_status'
  ];
begin
  for rec in
    select p.proname, pg_get_function_identity_arguments(p.oid) as args,
           (p.proname = any (v_publicas)) as en_lista,
           (pg_get_functiondef(p.oid) ~* 'exige_mi_negocio') as usa_guard
      from pg_proc p
      join pg_namespace ns on ns.oid = p.pronamespace
     where ns.nspname = 'public'
       and p.prokind = 'f'
       and p.prosecdef
       and p.prorettype <> 'trigger'::regtype
       and p.proname <> 'exige_mi_negocio'
       and has_function_privilege('anon', p.oid, 'execute')
  loop
    if not rec.en_lista then
      hallazgos := hallazgos || jsonb_build_object(
        'tipo', 'fuera-de-lista', 'nivel', 'bloqueante', 'ambito', 'seguridad',
        'funcion', rec.proname,
        'titulo', format('public.%s es SECURITY DEFINER y la puede ejecutar cualquiera sin cuenta', rec.proname),
        'detalle', format(
          'public.%s(%s) esta concedida a anon y no esta en la lista blanca de ' ||
          'vigilancia_bd_superficie_anon(). Con la clave publishable, que va en la web, se ' ||
          'llama por REST sin sesion. Si es del portal publico, anadela a la lista en una ' ||
          'migracion; si no: revoke execute on function public.%s(%s) from public, anon.',
          rec.proname, rec.args, rec.proname, rec.args));
    end if;
    if rec.usa_guard then
      hallazgos := hallazgos || jsonb_build_object(
        'tipo', 'guard-abierto', 'nivel', 'bloqueante', 'ambito', 'seguridad',
        'funcion', rec.proname,
        'titulo', format('public.%s se fia de exige_mi_negocio y esta abierta a anon', rec.proname),
        'detalle', format(
          'exige_mi_negocio deja pasar el uid nulo a proposito: sin sesion no comprueba nada. ' ||
          'Una funcion que se apoye en ese guard NO puede estar concedida a anon, porque ' ||
          'cualquiera operaria sobre el salon que quisiera. public.%s(%s).', rec.proname, rec.args));
    end if;
  end loop;

  for rec in
    select pol.tablename, pol.policyname, pol.cmd, pol.roles::text as roles
      from pg_policies pol
     where pol.schemaname = 'public'
       and pol.permissive = 'PERMISSIVE'
       and (btrim(coalesce(pol.qual, '')) = 'true' or btrim(coalesce(pol.with_check, '')) = 'true')
       and pol.roles && array['anon', 'authenticated', 'public']::name[]
  loop
    hallazgos := hallazgos || jsonb_build_object(
      'tipo', 'politica-abierta', 'nivel', 'bloqueante', 'ambito', 'seguridad',
      'funcion', rec.tablename || '-' || rec.policyname,
      'titulo', format('La tabla %s tiene una politica abierta a todos (%s)', rec.tablename, rec.policyname),
      'detalle', format(
        'La politica %s (%s, roles %s) es USING/WITH CHECK (true): cualquier usuario registrado, ' ||
        'y el alta es libre, lee o escribe esa tabla entera. Atala al llamante o quitala.',
        rec.policyname, rec.cmd, rec.roles));
  end loop;

  return hallazgos;
end;
$fn$;

revoke all on function public.vigilancia_bd_superficie_anon() from public, anon, authenticated;
grant execute on function public.vigilancia_bd_superficie_anon() to service_role;

comment on function public.vigilancia_bd_superficie_anon() is
  'Vigilante de la superficie anonima: lista blanca de RPC publicas, funciones apoyadas en '
  'exige_mi_negocio y politicas USING (true). Solo service_role. Bridge: bd-rpc-anon.mjs.';

notify pgrst, 'reload schema';
