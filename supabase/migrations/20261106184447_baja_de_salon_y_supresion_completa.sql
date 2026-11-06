-- La baja de un salon y la supresion de una clienta, de verdad (H-3.4).
--
-- POR QUE. La politica de privacidad prometia un "borrado en cascada" que no existia:
--   * eliminar_propia_cuenta() y staff_delete_account() borraban la cuenta y dejaban clientas,
--     citas, fotos y conversaciones huerfanas, sin nadie que pudiera llegar a ellas. Y no
--     tocaban Stripe: la suscripcion seguia viva y cobrando.
--   * anonimizar_cliente() se dejaba pruebas de alergia (dato de salud), conversaciones,
--     campanas, avisos, whatsapp_eventos y el texto de las resenas. Medido el 6 nov 2026: el
--     nombre de clientas aparecia ademas en hallazgos_ia, eventos_negocio y chispa_memoria.
--   * Un salon con la suscripcion caducada no podia anonimizar a nadie ni borrar su propia
--     cuenta: la puerta de suscripcion lo paraba. Un derecho no depende de que se pague.
--   * exportar_datos_negocio() devolvia solo clientas y citas. Al acabar el contrato hay que
--     devolver los datos (art. 28.3.g RGPD).
--   * El visitante de la demo podia borrar la cuenta compartida llamando a la RPC: el "no se
--     puede" solo estaba en el boton.
--
-- COMO. Una unica clasificacion de tablas (baja_salon_clasificacion) manda sobre la baja y la
-- exportacion, y el vigilante bd-baja-salon bloquea si aparece una tabla sin clasificar: la
-- proxima tabla con datos personales no puede escaparse en silencio.
-- Lo fiscal y los registros de jornada NO se borran: la ley obliga a conservarlos y quedan
-- bloqueados (art. 33.3 LOPDGDD). bajas_salon deja la prueba de cada baja y hasta cuando.
-- Runbook: docs/RUNBOOK-BAJA-SALON.md.

-- 1. La supresion pasa por la puerta de suscripcion ---------------------------------------
-- mecha.supresion_rgpd solo lo pone una definer con set_config dentro de su transaccion.
-- PostgREST no expone pg_catalog, asi que el cliente no puede ponerlo.
create or replace function public.exige_negocio_con_acceso()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_uid uuid := (select auth.uid());
  v_neg text;
begin
  if v_uid is null then
    return null;
  end if;

  if coalesce(current_setting('mecha.supresion_rgpd', true), '') = 'on' then
    return null;
  end if;

  if (select public.is_staff()) then
    return null;
  end if;

  select p.negocio_id into v_neg from public.profiles p where p.id = v_uid;

  -- Sin perfil no hay negocio que comprobar; de cerrarle el paso ya se encarga la RLS.
  if v_neg is null then
    return null;
  end if;

  if not (select public.negocio_con_acceso(v_neg)) then
    raise exception 'suscripcion_inactiva'
      using errcode = '42501',
            hint = 'La suscripcion de este salon no esta activa. Se pueden consultar y exportar los datos, pero no crear ni modificar.';
  end if;

  return null;
end;
$fn$;

-- 2. Que se hace con cada tabla -------------------------------------------------------------
--   borrar     la fila se elimina: el salon ya no existe y nada obliga a guardarla.
--   limpiar    la fila se queda sin datos personales (la referencian registros que se conservan).
--   legal      intacta y bloqueada: obligacion fiscal o laboral.
--   sin_datos  catalogo sin datos personales, o ids que ya no identifican a nadie.
--   cuentas    se borran con borrar_cuenta_datos().
-- La tercera columna dice si entra en la exportacion que se devuelve al salon.
create or replace function public.baja_salon_clasificacion()
returns table (tabla text, tratamiento text, exportar boolean)
language sql
immutable
set search_path to 'public'
as $fn$
  values
    ('agenda_ojos_latido', 'borrar', false),
    ('audit_log', 'borrar', false),
    ('auditoria_registros', 'borrar', false),
    ('bloqueos_profesional', 'borrar', false),
    ('campana_destinatarios', 'borrar', true),
    ('campanas', 'borrar', true),
    ('chispa_acciones', 'borrar', false),
    ('chispa_auditoria', 'borrar', false),
    ('chispa_memoria', 'borrar', false),
    ('cita_pago_enlaces', 'borrar', false),
    ('citas_propuestas_cambio', 'borrar', false),
    ('cliente_fotos', 'borrar', true),
    ('cola_dia', 'borrar', false),
    ('consentimientos_cliente', 'borrar', true),
    ('contratos', 'borrar', false),
    ('conversaciones', 'borrar', true),
    ('conversaciones_ia', 'borrar', true),
    ('cumpleanos_avisos', 'borrar', false),
    ('errores_cliente', 'borrar', false),
    ('eventos_negocio', 'borrar', false),
    ('fichas_tecnicas_color', 'borrar', true),
    ('fuga_clientas_avisos', 'borrar', false),
    ('grupos_familiares', 'borrar', true),
    ('hallazgos_ia', 'borrar', false),
    ('hallazgos_notificaciones', 'borrar', false),
    ('informes_periodicos_enviados', 'borrar', false),
    ('lista_espera', 'borrar', true),
    ('lista_espera_avisos', 'borrar', false),
    ('lista_espera_ofertas', 'borrar', false),
    ('logros_desbloqueados', 'borrar', true),
    ('movimientos_inventario', 'borrar', false),
    ('n8n_webhook_config', 'borrar', false),
    ('negocio_config', 'borrar', false),
    ('negocio_fotos', 'borrar', false),
    ('notas_internas_cliente', 'borrar', true),
    ('objetivos_profesional', 'borrar', false),
    ('planes_ia', 'borrar', false),
    ('presupuestos', 'borrar', true),
    ('pruebas_alergia', 'borrar', true),
    ('recompensas_canjeadas', 'borrar', true),
    ('resenas', 'borrar', true),
    ('reservas_grupo', 'borrar', true),
    ('salon_acceso', 'borrar', false),
    ('soporte_mensajes', 'borrar', false),
    ('turnos_intercambio', 'borrar', false),
    ('whatsapp_eventos', 'borrar', false),

    ('citas', 'limpiar', true),
    ('clientes', 'limpiar', true),
    ('negocio_pasarela', 'limpiar', false),
    ('negocio_portal', 'limpiar', false),
    ('profesionales', 'limpiar', true),

    ('cobros', 'legal', true),
    ('config_fiscal', 'legal', true),
    ('facturas', 'legal', true),
    ('fichajes', 'legal', true),
    ('gastos', 'legal', true),
    ('jornada_correcciones', 'legal', true),
    ('pagos', 'legal', true),
    ('sesiones_caja', 'legal', true),
    ('tarjetas_regalo', 'legal', true),
    ('tickets_verifactu', 'legal', true),

    ('bajas_salon', 'sin_datos', false),
    ('bonos', 'sin_datos', true),
    ('categorias_servicio', 'sin_datos', true),
    ('cierres_negocio', 'sin_datos', false),
    ('cita_consumos', 'sin_datos', false),
    ('cita_fases', 'sin_datos', false),
    ('cita_productos', 'sin_datos', true),
    ('citas_historial', 'sin_datos', false),
    ('comisiones', 'sin_datos', true),
    ('comisiones_por_categoria', 'sin_datos', false),
    ('comisiones_tramos', 'sin_datos', false),
    ('inventario', 'sin_datos', true),
    ('logros', 'sin_datos', false),
    ('negocio_clasificacion', 'sin_datos', false),
    ('negocio_horarios', 'sin_datos', false),
    ('negocio_limites', 'sin_datos', false),
    ('niveles_fidelizacion', 'sin_datos', false),
    ('presupuesto_conceptos', 'sin_datos', false),
    ('productos', 'sin_datos', true),
    ('profesional_categorias_historial', 'sin_datos', false),
    ('recompensas', 'sin_datos', false),
    ('recursos', 'sin_datos', false),
    ('service_addons', 'sin_datos', true),
    ('service_category_pricing', 'sin_datos', false),
    ('service_variants', 'sin_datos', true),
    ('servicios', 'sin_datos', true),
    ('servicios_combinables', 'sin_datos', false),
    ('servicios_sugeridos', 'sin_datos', false),

    ('profiles', 'cuentas', false)
$fn$;

-- 3. Supresion de una clienta ----------------------------------------------------------------
-- Los campos de ficha y de cita, en un solo sitio: los usan la supresion y la baja.
create or replace function public.limpiar_clientas_y_citas(p_negocio_id text, p_cliente_id uuid default null)
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $fn$
declare
  v_citas int;
begin
  -- La cita se conserva (vinculo con el cobro, que es registro fiscal); su texto
  -- libre y su formula, no.
  update citas set
    notas = null,
    formula_producto = null,
    formula_tono = null,
    formula_tiempo_min = null,
    formula_resultado = null,
    formula_notas = null
  where negocio_id = p_negocio_id
    and (p_cliente_id is null or cliente_id = p_cliente_id)
    and (notas is not null or formula_producto is not null or formula_tono is not null
         or formula_tiempo_min is not null or formula_resultado is not null
         or formula_notas is not null);
  get diagnostics v_citas = row_count;

  update bono_sesiones s set notas = null
    from bonos b
   where b.id = s.bono_id
     and b.negocio_id = p_negocio_id
     and (p_cliente_id is null or b.cliente_id = p_cliente_id)
     and s.notas is not null;

  update clientes set
    nombre = 'Cliente anonimizado',
    telefono = null, email = null, fecha_nacimiento = null,
    notas = null, alergias = null, bebida_preferida = null,
    sensibilidades_cuero = null, canal_preferido = null, idioma = null,
    bloqueo_motivo = null, etiquetas = '{}',
    consiente_ia = false, consiente_ia_origen = null, consiente_ia_fecha = null,
    updated_at = now()
  where negocio_id = p_negocio_id
    and (p_cliente_id is null or id = p_cliente_id);

  return v_citas;
end;
$fn$;

-- Sin controles de llamante: solo la llaman definers que ya los hicieron, y service_role.
create or replace function public.anonimizar_cliente_datos(p_negocio_id text, p_cliente_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $fn$
declare
  v_nombre text;
  v_aguja text;
  v_tel text;
  v_email text;
  v_citas uuid[];
  v_citas_txt text[];
  v_fotos text[];
  v_pdfs text[];
  v_fichas int;
  v_notas int;
  v_citas_limpias int;
begin
  select c.nombre, public.normalizar_telefono(c.telefono), lower(nullif(btrim(c.email), ''))
    into v_nombre, v_tel, v_email
    from clientes c
   where c.id = p_cliente_id and c.negocio_id = p_negocio_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Cliente no encontrado');
  end if;

  if length(coalesce(v_tel, '')) < 7 then
    v_tel := null;
  end if;

  -- El nombre tambien vive en texto libre (hallazgos, memoria de Chispa). Uno corto daria
  -- falsos positivos: "Ana" esta dentro de "semana".
  if length(btrim(v_nombre)) >= 6 and v_nombre <> 'Cliente anonimizado' then
    v_aguja := lower(btrim(v_nombre));
  end if;

  select coalesce(array_agg(id), '{}'), coalesce(array_agg(id::text), '{}')
    into v_citas, v_citas_txt
    from citas where cliente_id = p_cliente_id and negocio_id = p_negocio_id;

  select coalesce(array_agg(storage_path), '{}'::text[]) into v_fotos
    from cliente_fotos
   where cliente_id = p_cliente_id and negocio_id = p_negocio_id and storage_path is not null;

  -- Lo que cuelga de su telefono o su correo sin cliente_id: un presupuesto o una conversacion
  -- de antes de tener ficha. Solo si no esta ligado a otra clienta: una familia puede
  -- compartir telefono.
  select coalesce(array_agg(pdf_path) filter (where pdf_path is not null), '{}'::text[]) into v_pdfs
    from presupuestos
   where negocio_id = p_negocio_id
     and (cliente_id = p_cliente_id
          or (cliente_id is null and (public.normalizar_telefono(contacto_telefono) = v_tel
                                      or lower(contacto_email) = v_email)));

  delete from cliente_fotos where cliente_id = p_cliente_id and negocio_id = p_negocio_id;
  delete from consentimientos_cliente where cliente_id = p_cliente_id and negocio_id = p_negocio_id;

  -- Datos de salud (art. 9 RGPD).
  delete from fichas_tecnicas_color where cliente_id = p_cliente_id and negocio_id = p_negocio_id;
  get diagnostics v_fichas = row_count;
  delete from pruebas_alergia where cliente_id = p_cliente_id and negocio_id = p_negocio_id;

  delete from notas_internas_cliente where cliente_id = p_cliente_id and negocio_id = p_negocio_id;
  get diagnostics v_notas = row_count;

  delete from conversaciones_ia
   where negocio_id = p_negocio_id
     and (cliente_id = p_cliente_id
          or cita_id = any (v_citas)
          or (cliente_id is null and public.normalizar_telefono(telefono) = v_tel));

  delete from conversaciones
   where negocio_id = p_negocio_id
     and (cliente_id = p_cliente_id
          or (cliente_id is null and (public.normalizar_telefono(contacto_telefono) = v_tel
                                      or lower(contacto_email) = v_email)));

  delete from campana_destinatarios
   where negocio_id = p_negocio_id
     and (cliente_id = p_cliente_id
          or (cliente_id is null and (public.normalizar_telefono(contacto) = v_tel
                                      or lower(contacto) = v_email)));

  delete from cumpleanos_avisos where cliente_id = p_cliente_id and negocio_id = p_negocio_id;
  delete from fuga_clientas_avisos where cliente_id = p_cliente_id and negocio_id = p_negocio_id;
  delete from logros_desbloqueados where cliente_id = p_cliente_id and negocio_id = p_negocio_id;

  update recompensas_canjeadas set notas = null
   where cliente_id = p_cliente_id and negocio_id = p_negocio_id and notas is not null;

  -- El nombre del grupo suele ser su apellido, y sin responsable el grupo no tiene sentido.
  delete from grupos_familiares where responsable_id = p_cliente_id and negocio_id = p_negocio_id;
  delete from grupo_familiar_miembros where cliente_id = p_cliente_id;

  update cola_dia set cliente_nombre = 'Cliente anonimizado', telefono = null, notas = null
   where negocio_id = p_negocio_id
     and (cliente_id = p_cliente_id
          or (cliente_id is null and public.normalizar_telefono(telefono) = v_tel));

  delete from lista_espera_avisos a
   where a.negocio_id = p_negocio_id
     and (a.lista_espera_id in (select le.id from lista_espera le
                                 where le.cliente_id = p_cliente_id and le.negocio_id = p_negocio_id)
          or public.normalizar_telefono(a.telefono) = v_tel);

  update lista_espera set nombre = 'Cliente anonimizado', telefono = null, nota = null
   where negocio_id = p_negocio_id
     and (cliente_id = p_cliente_id
          or (cliente_id is null and public.normalizar_telefono(telefono) = v_tel));

  delete from whatsapp_eventos
   where cita_id = any (v_citas)
      or (negocio_id = p_negocio_id and public.normalizar_telefono(telefono) = v_tel);

  update reservas_grupo set nombre = 'Reserva anonimizada', contacto_nombre = 'Cliente anonimizado',
         contacto_telefono = null, contacto_email = null, notas = null
   where negocio_id = p_negocio_id
     and (public.normalizar_telefono(contacto_telefono) = v_tel or lower(contacto_email) = v_email);

  -- La puntuacion se queda: sin autor no identifica a nadie. Lo escrito por ella, no.
  update resenas set autor_nombre = 'Anonimo', ip_origen = null, comentario = null,
         mecha_comentario = null, mecha_mejora_comentario = null, profesional_comentario = null,
         respuesta_borrador = null
   where cliente_id = p_cliente_id and negocio_id = p_negocio_id;

  update presupuestos set contacto_nombre = 'Cliente anonimizado', contacto_telefono = null,
         contacto_email = null, notas = null, pdf_path = null
   where negocio_id = p_negocio_id
     and (cliente_id = p_cliente_id
          or (cliente_id is null and (public.normalizar_telefono(contacto_telefono) = v_tel
                                      or lower(contacto_email) = v_email)));

  delete from hallazgos_ia
   where negocio_id = p_negocio_id
     and ((entidad = 'cita' and entidad_id = any (v_citas_txt))
          or position(v_aguja in lower(concat_ws(' ', resumen, detalle, datos::text))) > 0);

  delete from hallazgos_notificaciones
   where negocio_id = p_negocio_id and position(v_aguja in lower(coalesce(resumen, ''))) > 0;

  delete from eventos_negocio
   where negocio_id = p_negocio_id
     and ((entidad in ('cita', 'citas') and entidad_id = any (v_citas_txt))
          or (entidad in ('cliente', 'clientes') and entidad_id = p_cliente_id::text)
          or position(v_aguja in lower(concat_ws(' ', resumen, datos::text))) > 0);

  delete from chispa_memoria
   where negocio_id = p_negocio_id and position(v_aguja in lower(coalesce(valor::text, ''))) > 0;

  delete from chispa_acciones
   where negocio_id = p_negocio_id
     and (target_id = p_cliente_id::text
          or position(v_aguja in lower(concat_ws(' ', target_label, estado_previo::text))) > 0);

  v_citas_limpias := public.limpiar_clientas_y_citas(p_negocio_id, p_cliente_id);

  return jsonb_build_object(
    'ok', true,
    'fotos_paths', to_jsonb(v_fotos),
    'pdf_paths', to_jsonb(v_pdfs),
    -- Se devuelve el recuento para que la UI pueda decir QUE se ha borrado: una
    -- supresion silenciosa no vale como prueba de que se atendio la solicitud.
    'fichas_color_borradas', v_fichas,
    'notas_internas_borradas', v_notas,
    'citas_limpiadas', v_citas_limpias
  );
end;
$fn$;

create or replace function public.anonimizar_cliente(p_cliente_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $fn$
declare
  v_negocio_id text;
  v_role text;
begin
  select negocio_id, role into v_negocio_id, v_role from profiles where id = auth.uid();
  if v_negocio_id is null then
    return jsonb_build_object('ok', false, 'error', 'Usuario no valido');
  end if;
  if v_role not in ('owner', 'admin') then
    return jsonb_build_object('ok', false, 'error', 'Solo el gestor puede anonimizar clientas');
  end if;

  -- La supresion es un derecho de la clienta: no espera a que el salon pague.
  perform set_config('mecha.supresion_rgpd', 'on', true);
  return public.anonimizar_cliente_datos(v_negocio_id, p_cliente_id);
end;
$fn$;

-- 4. Borrar una cuenta -----------------------------------------------------------------------
create or replace function public.borrar_cuenta_datos(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_email text;
begin
  select u.email into v_email from auth.users u where u.id = p_user_id;

  -- Las cuatro referencias NO ACTION que bloquearian el borrado fisico; el resto son SET NULL
  -- o CASCADE y las resuelve el propio borrado.
  update public.inventario set modificado_por = null where modificado_por = p_user_id;
  update public.movimientos_inventario set creado_por = null where creado_por = p_user_id;
  update public.citas set creado_por = null where creado_por = p_user_id;
  update public.citas set modificado_por = null where modificado_por = p_user_id;

  -- Su solicitud de alta tambien es un dato suyo.
  delete from public.solicitudes where lower(email) = lower(v_email);

  delete from public.profiles where id = p_user_id;
  -- Libera el correo; identities/sessions caen en cascada dentro del esquema auth
  delete from auth.users where id = p_user_id;
end;
$fn$;

-- Datos de clientas, una suscripcion que cobra o mas cuentas: el borrado de una cuenta no
-- puede resolver nada de eso, hace falta la baja tramitada.
create or replace function public.salon_exige_baja_tramitada(p_negocio_id text, p_cuenta uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $fn$
  select exists (select 1 from public.clientes where negocio_id = p_negocio_id)
      or exists (select 1 from public.citas where negocio_id = p_negocio_id)
      or exists (select 1 from public.cobros where negocio_id = p_negocio_id)
      or exists (select 1 from public.profiles
                  where negocio_id = p_negocio_id
                    and (id <> p_cuenta
                         or (stripe_subscription_id is not null
                             and suscripcion_estado in ('activa', 'pago_pendiente'))));
$fn$;

-- 5. Baja del salon --------------------------------------------------------------------------
create table if not exists public.bajas_salon (
  negocio_id text primary key,
  ejecutada_en timestamptz not null default now(),
  origen text not null check (origen in ('script', 'staff', 'autoservicio')),
  recuentos jsonb not null default '{}'::jsonb,
  -- Conservar para siempre tampoco es legal: hasta aqui lo fiscal (6 anos, art. 30 C. Comercio).
  -- El vigilante avisa cuando vence.
  conservar_hasta date not null
);

alter table public.bajas_salon enable row level security;
revoke all on table public.bajas_salon from anon, authenticated;
grant select on table public.bajas_salon to authenticated;
drop policy if exists bajas_salon_staff on public.bajas_salon;
create policy bajas_salon_staff on public.bajas_salon
  for select to authenticated using ((select public.is_staff()));

-- Nadie escribe aqui desde fuera, pero la regla es que toda tabla con negocio_id pase por la puerta.
drop trigger if exists trg_gate_suscripcion_exige_acceso on public.bajas_salon;
create trigger trg_gate_suscripcion_exige_acceso
  before insert or update or delete on public.bajas_salon
  for each statement execute function public.exige_negocio_con_acceso();

comment on table public.bajas_salon is
  'Prueba de cada baja de salon: cuando, por que via, que se borro y hasta cuando se conserva lo legal.';

create or replace function public.baja_salon_previa(p_negocio_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
declare
  v_bloqueos text[] := '{}';
  v_tablas jsonb := '{}'::jsonb;
  v_senales int;
  v_futuras int;
  v_objetos int;
  v_n bigint;
  r record;
begin
  if p_negocio_id in ('demo_salon_001', '__publico__')
     or exists (select 1 from negocio_clasificacion c where c.negocio_id = p_negocio_id and c.tipo = 'demo') then
    v_bloqueos := array_append(v_bloqueos, 'negocio_protegido');
  end if;

  if exists (select 1 from bajas_salon b where b.negocio_id = p_negocio_id) then
    v_bloqueos := array_append(v_bloqueos, 'ya_dado_de_baja');
  end if;

  if not exists (select 1 from profiles p where p.negocio_id = p_negocio_id)
     and not exists (select 1 from negocio_portal n where n.negocio_id = p_negocio_id)
     and not exists (select 1 from negocio_config n where n.negocio_id = p_negocio_id) then
    v_bloqueos := array_append(v_bloqueos, 'negocio_no_encontrado');
  end if;

  -- Borrar la cuenta no para a Stripe: seguiria cobrando a quien ya no puede entrar.
  if exists (select 1 from profiles p
              where p.negocio_id = p_negocio_id
                and p.stripe_subscription_id is not null
                and p.suscripcion_estado in ('activa', 'pago_pendiente')) then
    v_bloqueos := array_append(v_bloqueos, 'suscripcion_viva');
  end if;

  select count(*) filter (where c.deposito_pagado is true
                            or exists (select 1 from pagos g where g.cita_id = c.id and g.estado = 'pagado')),
         count(*)
    into v_senales, v_futuras
    from citas c
   where c.negocio_id = p_negocio_id
     and c.inicio > now()
     and c.estado in ('pendiente', 'confirmada');

  -- Dinero de clientas por citas que no se van a dar: el salon tiene que devolverlo antes.
  if v_senales > 0 then
    v_bloqueos := array_append(v_bloqueos, 'senales_por_devolver');
  end if;

  for r in select t.tabla, t.tratamiento from public.baja_salon_clasificacion() t where t.tabla <> 'bajas_salon' loop
    execute format('select count(*) from public.%I where negocio_id = $1', r.tabla) into v_n using p_negocio_id;
    if v_n > 0 then
      v_tablas := jsonb_set(v_tablas, array[r.tratamiento],
                            coalesce(v_tablas -> r.tratamiento, '{}'::jsonb) || jsonb_build_object(r.tabla, v_n));
    end if;
  end loop;

  select count(*) into v_objetos from storage.objects o where split_part(o.name, '/', 1) = p_negocio_id;

  return jsonb_build_object(
    'negocio_id', p_negocio_id,
    'bloqueos', to_jsonb(v_bloqueos),
    'citas_futuras', v_futuras,
    'citas_futuras_con_pago', v_senales,
    'objetos_storage', v_objetos,
    'tablas', v_tablas
  );
end;
$fn$;

create or replace function public.baja_salon_datos(p_negocio_id text, p_origen text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_recuentos jsonb := '{}'::jsonb;
  v_n bigint;
  v_cuentas int := 0;
  v_staff int := 0;
  r record;
begin
  if p_negocio_id in ('demo_salon_001', '__publico__') then
    raise exception 'negocio_protegido';
  end if;

  perform set_config('mecha.supresion_rgpd', 'on', true);

  -- Antes que nada: si quedara una cita viva, los crons seguirian trabajando con ella.
  update public.citas set estado = 'cancelada'
   where negocio_id = p_negocio_id and inicio > now() and estado in ('pendiente', 'confirmada');
  get diagnostics v_n = row_count;
  v_recuentos := v_recuentos || jsonb_build_object('citas_futuras_canceladas', v_n);

  v_n := public.limpiar_clientas_y_citas(p_negocio_id);
  v_recuentos := v_recuentos || jsonb_build_object('citas_limpiadas', v_n);

  -- El nombre se queda: el registro de jornada, que se conserva, tiene que identificar a la
  -- persona. El contacto y la foto, no.
  update public.profesionales
     set telefono = null, email = null, foto_perfil = null, activo = false, profile_id = null
   where negocio_id = p_negocio_id;

  -- razon_social, nif y direccion_fiscal se quedan: identifican al emisor de lo fiscal.
  update public.negocio_portal set
    portal_activo = false, directorio_visible = false, nombre_publico = null, logo_url = null,
    fondo_portal_url = null, direccion = null, telefono = null, web = null, descripcion = null,
    link_resena_google = null, lat = null, lng = null, updated_at = now()
  where negocio_id = p_negocio_id;

  -- La cuenta conectada se queda para conciliar disputas; lo que se apaga es cobrar con ella.
  update public.negocio_pasarela set configurado = false, updated_at = now()
   where negocio_id = p_negocio_id;

  -- Despues de todo lo anterior: los triggers de citas escriben en estas tablas.
  for r in select t.tabla from public.baja_salon_clasificacion() t where t.tratamiento = 'borrar' loop
    execute format('delete from public.%I where negocio_id = $1', r.tabla) using p_negocio_id;
    get diagnostics v_n = row_count;
    if v_n > 0 then
      v_recuentos := v_recuentos || jsonb_build_object(r.tabla, v_n);
    end if;
  end loop;

  for r in
    select p.id, exists (select 1 from public.staff s where lower(s.email) = lower(p.email)) as es_staff
      from public.profiles p where p.negocio_id = p_negocio_id
  loop
    if r.es_staff then
      v_staff := v_staff + 1;
    else
      perform public.borrar_cuenta_datos(r.id);
      v_cuentas := v_cuentas + 1;
    end if;
  end loop;

  v_recuentos := v_recuentos || jsonb_build_object(
    'cuentas_borradas', v_cuentas, 'cuentas_staff_conservadas', v_staff);

  insert into public.bajas_salon (negocio_id, origen, recuentos, conservar_hasta)
  values (p_negocio_id, p_origen, v_recuentos, (now() + interval '6 years')::date);

  return jsonb_build_object('ok', true, 'negocio_id', p_negocio_id, 'recuentos', v_recuentos);
end;
$fn$;

-- La puerta del operador. Irreversible y solo para service_role: una sesion de staff robada
-- no puede vaciar a un cliente.
create or replace function public.baja_salon_ejecutar(p_negocio_id text, p_confirmacion text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_bloqueos jsonb;
begin
  if p_confirmacion is distinct from p_negocio_id then
    raise exception 'confirmacion_incorrecta';
  end if;

  v_bloqueos := public.baja_salon_previa(p_negocio_id) -> 'bloqueos';
  if jsonb_array_length(v_bloqueos) > 0 then
    raise exception 'baja_bloqueada: %', v_bloqueos;
  end if;

  return public.baja_salon_datos(p_negocio_id, 'script');
end;
$fn$;

-- Los ficheros no se pueden borrar desde SQL (solo por la API de Storage). Lo que siga aqui es
-- trabajo pendiente: el script lo limpia y el vigilante avisa si alguien lo olvida.
create or replace function public.baja_salon_storage_pendiente()
returns table (negocio_id text, bucket text, ruta text)
language sql
stable
security definer
set search_path to 'public'
as $fn$
  select b.negocio_id, o.bucket_id, o.name
    from public.bajas_salon b
    join storage.objects o on split_part(o.name, '/', 1) = b.negocio_id;
$fn$;

-- 6. Las dos puertas de siempre ya no dejan huerfanos ---------------------------------------
create or replace function public.eliminar_propia_cuenta()
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_uid uuid := auth.uid();
  v_neg text;
  v_role text;
  v_email text;
  v_demo boolean;
begin
  if v_uid is null then
    raise exception 'No autenticado';
  end if;

  select p.negocio_id, p.role::text, p.email, coalesce(p.es_cuenta_demo, false)
    into v_neg, v_role, v_email, v_demo
    from public.profiles p
   where p.id = v_uid;

  -- La cuenta de la demo es compartida: borrarla se la quita a todos los visitantes.
  if v_demo or v_neg = 'demo_salon_001' then
    raise exception 'cannot_delete_demo';
  end if;

  if exists (select 1 from public.staff s where lower(s.email) = lower(v_email)) then
    raise exception 'cannot_delete_staff';
  end if;

  -- Una cuenta se puede borrar aunque la suscripcion del salon este caducada.
  perform set_config('mecha.supresion_rgpd', 'on', true);

  if v_role = 'owner' and v_neg is not null then
    if public.salon_exige_baja_tramitada(v_neg, v_uid) then
      raise exception 'baja_salon_requerida'
        using hint = 'El salon tiene datos: su baja se tramita desde soporte, no borrando la cuenta.';
    end if;
    -- Salon vacio: nada que devolver ni que conservar. Se cierra entero, cuenta incluida.
    perform public.baja_salon_datos(v_neg, 'autoservicio');
    return true;
  end if;

  perform public.borrar_cuenta_datos(v_uid);
  return true;
end;
$fn$;

create or replace function public.staff_delete_account(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  target_email text;
  target_role text;
  target_negocio_id text;
begin
  if not is_staff() then
    raise exception 'not_authorized';
  end if;

  if target_user_id = auth.uid() then
    raise exception 'cannot_delete_self';
  end if;

  -- el correo puede estar solo en auth.users si el perfil quedo huerfano
  select p.email, p.role, p.negocio_id into target_email, target_role, target_negocio_id
    from public.profiles p where p.id = target_user_id;

  if target_email is null then
    select u.email into target_email from auth.users u where u.id = target_user_id;
  end if;

  if target_email is null then
    raise exception 'account_not_found';
  end if;

  if exists (select 1 from public.staff s where lower(s.email) = lower(target_email)) then
    raise exception 'cannot_delete_staff';
  end if;

  if lower(target_email) in ('demo.publico@mecha.app', 'demo@hairy.app') then
    raise exception 'cannot_delete_demo';
  end if;

  if target_role = 'owner' and target_negocio_id is not null then
    if public.salon_exige_baja_tramitada(target_negocio_id, target_user_id) then
      raise exception 'baja_salon_requerida'
        using hint = 'El salon tiene datos: usa scripts/baja-salon.mjs (docs/RUNBOOK-BAJA-SALON.md).';
    end if;
    perform public.baja_salon_datos(target_negocio_id, 'staff');
    return;
  end if;

  perform public.borrar_cuenta_datos(target_user_id);
end;
$fn$;

-- 7. Devolver los datos ----------------------------------------------------------------------
create or replace function public.exportar_negocio_datos(p_negocio_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $fn$
declare
  v_out jsonb := jsonb_build_object('ok', true, 'exportado_at', now(), 'negocio_id', p_negocio_id);
  v_filas jsonb;
  r record;
begin
  for r in select t.tabla from public.baja_salon_clasificacion() t where t.exportar order by t.tabla loop
    -- Los tokens abren enlaces publicos: no se reparten en un fichero.
    execute format(
      'select coalesce(jsonb_agg(to_jsonb(x) - array[''token'', ''firma_token'']), ''[]''::jsonb) from public.%I x where x.negocio_id = $1',
      r.tabla)
      into v_filas using p_negocio_id;
    v_out := v_out || jsonb_build_object(r.tabla, v_filas);
  end loop;

  -- Las hijas sin negocio_id.
  return v_out || jsonb_build_object(
    'cobro_lineas', coalesce((select jsonb_agg(to_jsonb(l)) from cobro_lineas l
                               join cobros c on c.id = l.cobro_id where c.negocio_id = p_negocio_id), '[]'::jsonb),
    'presupuesto_lineas', coalesce((select jsonb_agg(to_jsonb(l)) from presupuesto_lineas l
                                     join presupuestos p on p.id = l.presupuesto_id where p.negocio_id = p_negocio_id), '[]'::jsonb),
    'mensajes_conversacion', coalesce((select jsonb_agg(to_jsonb(m)) from mensajes_conversacion m
                                        join conversaciones c on c.id = m.conversacion_id where c.negocio_id = p_negocio_id), '[]'::jsonb),
    'grupo_familiar_miembros', coalesce((select jsonb_agg(to_jsonb(m)) from grupo_familiar_miembros m
                                          join grupos_familiares g on g.id = m.grupo_id where g.negocio_id = p_negocio_id), '[]'::jsonb),
    'bono_sesiones', coalesce((select jsonb_agg(to_jsonb(s)) from bono_sesiones s
                                join bonos b on b.id = s.bono_id where b.negocio_id = p_negocio_id), '[]'::jsonb)
  );
end;
$fn$;

create or replace function public.exportar_datos_negocio()
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $fn$
declare
  v_negocio_id text;
  v_role text;
begin
  select negocio_id, role into v_negocio_id, v_role from profiles where id = auth.uid();
  if v_negocio_id is null then
    return jsonb_build_object('ok', false, 'error', 'Usuario no valido');
  end if;
  if v_role not in ('owner', 'admin') then
    return jsonb_build_object('ok', false, 'error', 'Solo el gestor puede exportar los datos');
  end if;

  return public.exportar_negocio_datos(v_negocio_id);
end;
$fn$;

create or replace function public.exportar_datos_cliente(p_cliente_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $fn$
declare
  v_negocio_id text;
  v_role text;
begin
  select negocio_id, role into v_negocio_id, v_role from profiles where id = auth.uid();
  if v_negocio_id is null then
    return jsonb_build_object('ok', false, 'error', 'Usuario no valido');
  end if;
  if v_role not in ('owner', 'admin') then
    return jsonb_build_object('ok', false, 'error', 'Solo el gestor puede exportar los datos de una clienta');
  end if;

  if not exists (select 1 from clientes where id = p_cliente_id and negocio_id = v_negocio_id) then
    return jsonb_build_object('ok', false, 'error', 'Cliente no encontrada');
  end if;

  return jsonb_build_object(
    'ok', true,
    'exportado_at', now(),
    'negocio_id', v_negocio_id,
    'cliente', (select to_jsonb(c) from clientes c where c.id = p_cliente_id and c.negocio_id = v_negocio_id),
    'citas', coalesce((select jsonb_agg(to_jsonb(t) order by t.inicio) from citas t where t.cliente_id = p_cliente_id and t.negocio_id = v_negocio_id), '[]'::jsonb),
    'cobros', coalesce((select jsonb_agg(to_jsonb(co)) from cobros co where co.cliente_id = p_cliente_id and co.negocio_id = v_negocio_id), '[]'::jsonb),
    'presupuestos', coalesce((select jsonb_agg(to_jsonb(p) - 'token') from presupuestos p where p.cliente_id = p_cliente_id and p.negocio_id = v_negocio_id), '[]'::jsonb),
    'fichas_tecnicas', coalesce((select jsonb_agg(to_jsonb(f)) from fichas_tecnicas_color f where f.cliente_id = p_cliente_id and f.negocio_id = v_negocio_id), '[]'::jsonb),
    'pruebas_alergia', coalesce((select jsonb_agg(to_jsonb(a)) from pruebas_alergia a where a.cliente_id = p_cliente_id and a.negocio_id = v_negocio_id), '[]'::jsonb),
    'notas_internas', coalesce((select jsonb_agg(to_jsonb(n)) from notas_internas_cliente n where n.cliente_id = p_cliente_id and n.negocio_id = v_negocio_id), '[]'::jsonb),
    'consentimientos', coalesce((select jsonb_agg(to_jsonb(cs)) from consentimientos_cliente cs where cs.cliente_id = p_cliente_id and cs.negocio_id = v_negocio_id), '[]'::jsonb),
    'resenas', coalesce((select jsonb_agg(to_jsonb(r)) from resenas r where r.cliente_id = p_cliente_id and r.negocio_id = v_negocio_id), '[]'::jsonb),
    'lista_espera', coalesce((select jsonb_agg(to_jsonb(le)) from lista_espera le where le.cliente_id = p_cliente_id and le.negocio_id = v_negocio_id), '[]'::jsonb),
    'fotos', coalesce((select jsonb_agg(to_jsonb(f)) from cliente_fotos f where f.cliente_id = p_cliente_id and f.negocio_id = v_negocio_id), '[]'::jsonb),
    'conversaciones', coalesce((select jsonb_agg(to_jsonb(c) || jsonb_build_object(
                                  'mensajes', coalesce((select jsonb_agg(to_jsonb(m)) from mensajes_conversacion m where m.conversacion_id = c.id), '[]'::jsonb)))
                                from conversaciones c where c.cliente_id = p_cliente_id and c.negocio_id = v_negocio_id), '[]'::jsonb),
    'conversaciones_ia', coalesce((select jsonb_agg(to_jsonb(c)) from conversaciones_ia c where c.cliente_id = p_cliente_id and c.negocio_id = v_negocio_id), '[]'::jsonb),
    'campanas_recibidas', coalesce((select jsonb_agg(to_jsonb(d)) from campana_destinatarios d where d.cliente_id = p_cliente_id and d.negocio_id = v_negocio_id), '[]'::jsonb),
    'bonos', coalesce((select jsonb_agg(to_jsonb(b)) from bonos b where b.cliente_id = p_cliente_id and b.negocio_id = v_negocio_id), '[]'::jsonb),
    'recompensas', coalesce((select jsonb_agg(to_jsonb(rc)) from recompensas_canjeadas rc where rc.cliente_id = p_cliente_id and rc.negocio_id = v_negocio_id), '[]'::jsonb)
  );
end;
$fn$;

-- 8. El vigilante ----------------------------------------------------------------------------
create or replace function public.vigilancia_bd_baja_salon()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
declare
  hallazgos jsonb := '[]'::jsonb;
  rec record;
  v_supresion text := pg_get_functiondef('public.anonimizar_cliente_datos(text,uuid)'::regprocedure);
begin
  for rec in
    select c.table_name as tabla
      from information_schema.columns c
      join information_schema.tables t
        on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
     where c.table_schema = 'public' and c.column_name = 'negocio_id'
       and c.table_name not in (select x.tabla from public.baja_salon_clasificacion() x)
  loop
    hallazgos := hallazgos || jsonb_build_object(
      'tipo', 'sin-clasificar', 'nivel', 'bloqueante', 'ambito', 'seguridad', 'funcion', rec.tabla,
      'titulo', format('La tabla %s no esta clasificada para la baja de un salon', rec.tabla),
      'detalle', format(
        'public.%s tiene negocio_id y no aparece en baja_salon_clasificacion(): si guarda datos ' ||
        'personales sobreviviria a la baja del salon, que es justo el incumplimiento que se ' ||
        'arreglo con H-3.4. Anadela en una migracion, con su tratamiento.', rec.tabla));
  end loop;

  for rec in
    select x.tabla from public.baja_salon_clasificacion() x
     where to_regclass('public.' || quote_ident(x.tabla)) is null
  loop
    hallazgos := hallazgos || jsonb_build_object(
      'tipo', 'tabla-fantasma', 'nivel', 'bloqueante', 'ambito', 'seguridad', 'funcion', rec.tabla,
      'titulo', format('La clasificacion de la baja nombra una tabla que no existe: %s', rec.tabla),
      'detalle', 'baja_salon_previa() y baja_salon_datos() fallarian al llegar a ella. Quitala de baja_salon_clasificacion().');
  end loop;

  for rec in
    select distinct c.conrelid::regclass::text as tabla
      from pg_constraint c
     where c.contype = 'f'
       and c.confrelid = 'public.clientes'::regclass
       and position(c.conrelid::regclass::text in v_supresion) = 0
       and c.conrelid::regclass::text not in (
         select x.tabla from public.baja_salon_clasificacion() x where x.tratamiento in ('legal', 'sin_datos'))
  loop
    hallazgos := hallazgos || jsonb_build_object(
      'tipo', 'fuera-de-supresion', 'nivel', 'bloqueante', 'ambito', 'seguridad', 'funcion', rec.tabla,
      'titulo', format('La tabla %s cuelga de clientes y la supresion no la toca', rec.tabla),
      'detalle', format(
        'public.%s apunta a clientes y anonimizar_cliente_datos() no la nombra: los datos de una ' ||
        'clienta que pide la supresion se quedarian ahi. Trátala en esa funcion o, si no guarda ' ||
        'datos personales, clasificala como sin_datos.', rec.tabla));
  end loop;

  for rec in select p.negocio_id, count(*) as n from public.baja_salon_storage_pendiente() p group by 1 loop
    hallazgos := hallazgos || jsonb_build_object(
      'tipo', 'storage-pendiente', 'nivel', 'aviso', 'ambito', 'seguridad', 'funcion', rec.negocio_id,
      'titulo', format('Quedan %s ficheros en Storage de un salon dado de baja', rec.n),
      'detalle', format('Salon %s. Se limpian con: node scripts/baja-salon.mjs --limpiar-storage', rec.negocio_id));
  end loop;

  for rec in select b.negocio_id, b.conservar_hasta from public.bajas_salon b where b.conservar_hasta < current_date loop
    hallazgos := hallazgos || jsonb_build_object(
      'tipo', 'plazo-vencido', 'nivel', 'aviso', 'ambito', 'seguridad', 'funcion', rec.negocio_id,
      'titulo', format('El plazo de conservacion del salon %s vencio el %s', rec.negocio_id, rec.conservar_hasta),
      'detalle', 'Lo fiscal y la jornada ya no tienen obligacion legal que los sostenga. Ver docs/RUNBOOK-BAJA-SALON.md.');
  end loop;

  return hallazgos;
end;
$fn$;

comment on function public.vigilancia_bd_baja_salon() is
  'Ninguna tabla escapa de la baja ni de la supresion, y nada queda pendiente tras una baja. '
  'Solo service_role. Bridge: bd-baja-salon.mjs.';

-- 9. Permisos --------------------------------------------------------------------------------
-- Se fian de su parametro a proposito: solo las llaman otras definer y service_role.
revoke all on function public.baja_salon_clasificacion() from public, anon, authenticated;
revoke all on function public.limpiar_clientas_y_citas(text, uuid) from public, anon, authenticated;
revoke all on function public.anonimizar_cliente_datos(text, uuid) from public, anon, authenticated;
revoke all on function public.borrar_cuenta_datos(uuid) from public, anon, authenticated;
revoke all on function public.salon_exige_baja_tramitada(text, uuid) from public, anon, authenticated;
revoke all on function public.baja_salon_previa(text) from public, anon, authenticated;
revoke all on function public.baja_salon_datos(text, text) from public, anon, authenticated;
revoke all on function public.baja_salon_ejecutar(text, text) from public, anon, authenticated;
revoke all on function public.baja_salon_storage_pendiente() from public, anon, authenticated;
revoke all on function public.exportar_negocio_datos(text) from public, anon, authenticated;
revoke all on function public.vigilancia_bd_baja_salon() from public, anon, authenticated;
grant execute on function public.baja_salon_clasificacion() to service_role;
grant execute on function public.limpiar_clientas_y_citas(text, uuid) to service_role;
grant execute on function public.anonimizar_cliente_datos(text, uuid) to service_role;
grant execute on function public.borrar_cuenta_datos(uuid) to service_role;
grant execute on function public.salon_exige_baja_tramitada(text, uuid) to service_role;
grant execute on function public.baja_salon_previa(text) to service_role;
grant execute on function public.baja_salon_datos(text, text) to service_role;
grant execute on function public.baja_salon_ejecutar(text, text) to service_role;
grant execute on function public.baja_salon_storage_pendiente() to service_role;
grant execute on function public.exportar_negocio_datos(text) to service_role;
grant execute on function public.vigilancia_bd_baja_salon() to service_role;

notify pgrst, 'reload schema';
