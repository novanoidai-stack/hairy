-- Cierra a `anon` todo lo que no es de verdad publico.
--
-- POR QUE. `exige_mi_negocio()` deja pasar el uid nulo A PROPOSITO: su comentario dice que
-- "ninguna funcion que llama a este guard esta concedida a anon". No era cierto. Medido el
-- 6 nov 2026: 196 funciones SECURITY DEFINER ejecutables con la clave publishable, y 14 de
-- ellas se fiaban solo de ese guard (upsert_config_fiscal, crear_factura_borrador,
-- generar_liquidacion, generar_registro_alta...). Cualquiera sin cuenta podia escribir en
-- el salon que quisiera. Ademas informe_periodico_destinatarios() devolvia los emails de
-- los titulares y citas_por_confirmar_telefono() las citas de un telefono en cualquier
-- salon. Son H-3.1/H-BD.2 y H-3.5 de la auditoria.
--
-- COMO. Lista blanca: solo se queda abierto a anon lo que el portal, el directorio y la
-- landing llaman sin sesion (contrastado con el codigo y con edge_logs de 3 dias). A los
-- crons, a n8n (usa la secret key, comprobado en edge_logs) y a las edges con clave de
-- servicio no les afecta: service_role conserva el permiso.
--
-- Lo vigila `bd-rpc-anon`: una funcion nueva abierta a anon fuera de esta lista bloquea.

do $migracion$
declare
  r record;
  -- Publicas de verdad. Su autorizacion es otra: slug + telefono, token, captcha, rate limit.
  v_publicas text[] := array[
    -- portal de reserva
    'portal_info', 'portal_dias_disponibles', 'portal_dias_disponibles_cadena',
    'disponibilidad_publica', 'disponibilidad_publica_cadena', 'sugerencias_portal',
    'crear_cita_publica', 'crear_cita_publica_cadena', 'crear_cita_publica_grupo',
    'lista_espera_unirse_publica', 'resenas_publicas', 'resenas_por_profesional',
    'crear_resena_publica',
    -- autogestion de la cita y consentimiento
    'cita_publica', 'cancelar_cita_publica', 'modificar_cita_publica',
    'confirmar_cita_oferta', 'responder_propuesta_cambio', 'actualizar_consentimiento_ia',
    -- pago y presupuesto por token
    'pago_info_publica', 'completar_datos_pago_publico', 'presupuesto_publico',
    'aceptar_presupuesto_publico', 'presupuesto_enviar_mensaje_publico',
    -- contacto, directorio y landing
    'negocio_contacto_publico', 'enviar_mensaje_contacto_publico', 'crear_solicitud_publica',
    'horas_llamada_ocupadas', 'buscar_salones_publico', 'ciudades_directorio_publico',
    'ciudades_externas_publico', 'salon_directorio_publico', 'salones_externos_publico',
    'registrar_error_cliente',
    -- ayudantes que evaluan las politicas RLS con rol anon, o que la app llama antes de
    -- tener sesion (devuelven vacio sin uid)
    'is_shared_demo_visitor', 'is_staff', 'is_team_member', 'my_app_role', 'my_negocio_id',
    'my_negocio_id_text', 'acceso_salon_estado', 'jornada_config', 'demo_visits_status'
  ];
  -- Solo las usan crons, n8n o edges con clave de servicio: ni anon ni authenticated.
  v_solo_servicio text[] := array[
    'informe_periodico_destinatarios', 'avisos_prueba_pendientes',
    'citas_por_confirmar_telefono', 'confirmar_cita_cliente', 'identificar_cliente',
    'citas_de_cliente', 'check_landing_rate_limit', 'autocompletar_citas',
    'caducar_propuestas_cambio', 'procesar_alertas_fuga', 'procesar_hallazgos_todos',
    'procesar_lista_espera', 'resembrar_demo', 'registrar_conversacion_ia',
    'resolver_enlace_pago', 'aplicar_suscripcion_stripe',
    'marcar_descuento_referido_aplicado', 'pasarela_stripe_account',
    'obtener_estadisticas_mecha', 'upsert_hallazgo_agenda', 'planes_ia_expirar',
    'gen_referral_code'
  ];
  -- SECURITY INVOKER que tampoco pintan nada para anon (RLS ya las frenaba).
  v_invoker_internas text[] := array[
    'asignar_candidato_hueco', 'candidatos_para_hueco', 'cita_producto_add',
    'cita_producto_remove', 'informe_rango_periodo', 'referral_paga'
  ];
begin
  for r in
    select p.oid::regprocedure as firma,
           p.proname,
           has_function_privilege('authenticated', p.oid, 'execute') as auth_ok
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prokind = 'f'
       and p.prorettype <> 'trigger'::regtype
       and has_function_privilege('anon', p.oid, 'execute')
       and not (p.proname = any (v_publicas))
       and (p.prosecdef or p.proname = any (v_invoker_internas))
  loop
    execute format('revoke execute on function %s from public, anon', r.firma);
    if r.proname = any (v_solo_servicio) then
      execute format('revoke execute on function %s from authenticated', r.firma);
    elsif r.auth_ok then
      -- Quien lo tenia heredado de PUBLIC lo conserva, ahora explicito.
      execute format('grant execute on function %s to authenticated', r.firma);
    end if;
    execute format('grant execute on function %s to service_role', r.firma);
  end loop;
end
$migracion$;

-- El guard decia algo falso: que ninguna funcion suya estaba concedida a anon. Ahora lo
-- garantiza la lista blanca y lo vigila bd-rpc-anon.
comment on function public.exige_mi_negocio(text, boolean) is
  'Guard de tenencia para RPC con negocio por parametro. Deja pasar el uid nulo A PROPOSITO '
  '(llamadas internas de otras definer y service_role): por eso ninguna funcion que lo use '
  'puede estar concedida a anon. Lo garantiza la lista blanca de cerrar_rpc_a_anon_lista_blanca '
  'y lo vigila bd-rpc-anon.';

notify pgrst, 'reload schema';
