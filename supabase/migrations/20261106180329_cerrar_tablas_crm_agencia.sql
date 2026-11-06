-- H-3.2: 19 tablas del CRM de la agencia (crm_*, team_*, socios, contratos_*, ...) vivian en
-- la BD de Mecha con una politica FOR ALL TO authenticated USING (true) y todos los GRANT
-- (TRUNCATE incluido). Como el alta es autoservicio y la cuenta de la demo es publica a
-- proposito, cualquiera podia leer y escribir leads con email y telefono y el % de
-- participacion de los socios.
--
-- Nada de Mecha las usa: 0 funciones, 0 politicas, 0 FKs, 0 vistas, 0 peticiones en
-- edge_logs. Se sembraron de golpe el 27 ago 2026 y no se han tocado desde entonces;
-- web_vercel trabaja contra su propio proyecto. No se borra ninguna fila: se quitan la
-- politica abierta y los GRANT. RLS sigue activa, asi que sin politica queda denegado para
-- anon y authenticated; service_role conserva el acceso por si hay que sacar los datos.

do $migracion$
declare
  t text;
begin
  foreach t in array array[
    'audit_leads', 'contratos_firma_tokens', 'contratos_partner', 'crm_actividades',
    'crm_email_templates', 'crm_emails', 'crm_errores', 'crm_leads', 'crm_n8n_runs',
    'crm_referentes', 'facturas_partner', 'role_permissions', 'socios', 'team_hilos',
    'team_invitaciones', 'team_mensajes', 'team_notificaciones', 'team_oauth_tokens',
    'team_tareas'
  ] loop
    execute format('drop policy if exists %I on public.%I', 'auth_all_' || t, t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'comment on table public.%I is %L', t,
      'Resto del CRM de la agencia, ajeno a Mecha. Cerrada a anon y authenticated el 6 nov 2026 '
      '(H-3.2). Solo service_role. Candidata a moverse al proyecto de novanoidai.com o borrarse.'
    );
  end loop;
end
$migracion$;

notify pgrst, 'reload schema';
