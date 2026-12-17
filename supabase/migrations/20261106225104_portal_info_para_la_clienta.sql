-- Lo que el portal necesita saber del salon. PROPUESTA del frente Portal.
--
-- POR QUE.
--   * zona: cada salon tiene la suya (zona_negocio). Sin este dato el portal escribe las horas en la
--     de la Peninsula, y en Canarias mostraria una hora de mas.
--   * funciones: la lista de espera, las resenas y la senal son del plan Estudio, pero el portal
--     entra sin sesion y plan_incluye no lo frena. Un salon de Esencial recibia solicitudes de lista
--     de espera en una pantalla que no puede abrir. El portal las esconde si el plan no las incluye.
--   * link_resena_google: guardado en Ajustes y sin usar. Tras una buena opinion se ofrece publicarla
--     tambien en Google.
--
-- La demo no tiene plan: es el escaparate y lo ensena todo.

create or replace function public.portal_info(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $fn$
  select case when np.negocio_id is null then null else jsonb_build_object(
    'negocio', jsonb_build_object(
      'slug', np.slug, 'nombre', np.nombre_publico, 'logo_url', np.logo_url, 'direccion', np.direccion,
      'telefono', np.telefono, 'web', np.web, 'idioma', np.idioma, 'mostrar_precios', np.mostrar_precios,
      'color_acento', np.color_acento,
      'ciudad', np.ciudad,
      'analytics_config', coalesce(np.analytics_config, '{"enabled": false, "measurementId": "", "consentGiven": false}'::jsonb),
      'captcha_site_key', np.captcha_site_key,
      'fondo_portal_url', np.fondo_portal_url,
      'suscripcion_activa', public.negocio_con_acceso(np.negocio_id),
      'zona', public.zona_negocio(np.negocio_id),
      'link_resena_google', np.link_resena_google,
      'funciones', jsonb_build_object(
        'lista_espera', np.negocio_id = 'demo_salon_001' or public.plan_incluye(np.negocio_id, 'lista_espera'),
        'resenas', np.negocio_id = 'demo_salon_001' or public.plan_incluye(np.negocio_id, 'resenas'),
        'senales', np.negocio_id = 'demo_salon_001' or public.plan_incluye(np.negocio_id, 'senales')
      )
    ),
    'servicios', case when not public.negocio_con_acceso(np.negocio_id) then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'nombre', s.nombre, 'descripcion', s.descripcion, 'precio', s.precio,
        'duracion', s.duracion_activa_min + coalesce(s.duracion_espera_min,0) + coalesce(s.duracion_activa_extra_min,0),
        'categoria', s.categoria, 'categoria_id', s.categoria_id, 'categoria_nombre', cs.nombre,
        'categoria_color', cs.color, 'prepago', coalesce(s.prepago_requerido, false), 'foto_url', s.foto_url
      ) order by cs.orden nulls last, s.nombre)
      from public.servicios s left join public.categorias_servicio cs on cs.id = s.categoria_id
      where s.negocio_id = np.negocio_id and s.reservable_online = true and s.activo = true
    ), '[]'::jsonb) end,
    'profesionales', case when not public.negocio_con_acceso(np.negocio_id) then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('id', pr.id, 'nombre', pr.nombre, 'color', pr.color) order by pr.nombre)
      from public.profesionales pr where pr.negocio_id = np.negocio_id and pr.activo = true
    ), '[]'::jsonb) end
  ) end
  from public.negocio_portal np where np.slug = p_slug and np.portal_activo = true;
$fn$;

notify pgrst, 'reload schema';
