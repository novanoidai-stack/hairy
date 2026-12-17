-- WhatsApp: distinguir "no hay nada que enviar" de "esta roto" (H-5.3, P-2.2).
--
-- Desde el 17 oct 2026 n8n dejo de registrar los acuses de entrega y nadie lo vio en tres
-- semanas: el panel solo mira cuando se envio por ultima vez, y eso no dice nada en un dia sin
-- citas. Se vigila lo que de verdad falla:
--   A. Hay mensajes pendientes y hace mas de una hora que no sale ninguno: la cola esta parada.
--   B. Salen mensajes y no vuelve ningun acuse: no sabemos si llegan.
--   C. Mas de un 20% de los envios fallan.
--
-- Y fuera las tres politicas SELECT identicas a la FOR ALL de su tabla (H-BD.11): cada una se
-- evaluaba dos veces por fila, y cita_fases va ademas por el canal de Realtime.

create or replace function public.vigilancia_bd_envios()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
declare
  hallazgos jsonb := '[]'::jsonb;
  v_pendientes int;
  v_ultimo timestamptz;
  v_enviados int;
  v_acuses int;
  v_fallos int;
begin
  v_pendientes := coalesce(jsonb_array_length(public.notificaciones_pendientes(200, 24)), 0);
  select ultimo_en into v_ultimo from public.latido_envios where id;

  if v_pendientes > 0 and (v_ultimo is null or v_ultimo < now() - interval '1 hour') then
    hallazgos := hallazgos || jsonb_build_object(
      'tipo', 'cola-parada', 'nivel', 'bloqueante', 'ambito', 'vigilancia', 'funcion', 'whatsapp',
      'titulo', format('Hay %s mensajes de WhatsApp sin enviar y la cola no se mueve', v_pendientes),
      'detalle', format(
        'El ultimo envio fue %s. n8n recoge la cola cada 2 minutos: si no sale nada, el flujo esta ' ||
        'parado o no puede autenticarse. Las clientas no reciben confirmaciones ni recordatorios.',
        coalesce(v_ultimo::text, 'nunca')));
  end if;

  select count(*) filter (where evento = 'enviado'),
         count(*) filter (where evento in ('delivered', 'read')),
         count(*) filter (where evento = 'fallo_envio')
    into v_enviados, v_acuses, v_fallos
    from public.whatsapp_eventos
   where created_at > now() - interval '7 days';

  if v_enviados >= 5 and v_acuses = 0 then
    hallazgos := hallazgos || jsonb_build_object(
      'tipo', 'sin-acuses', 'nivel', 'bloqueante', 'ambito', 'vigilancia', 'funcion', 'whatsapp',
      'titulo', format('%s mensajes enviados en 7 dias y ningun acuse de entrega', v_enviados),
      'detalle',
        'Meta no nos esta confirmando nada: no sabemos si los mensajes llegan. Suele ser el webhook ' ||
        'de Meta a n8n, o que n8n ya no llama a registrar_estado_whatsapp. Es posible que tampoco ' ||
        'entren las respuestas de las clientas.');
  end if;

  if v_enviados + v_fallos >= 10 and v_fallos::numeric / (v_enviados + v_fallos) > 0.2 then
    hallazgos := hallazgos || jsonb_build_object(
      'tipo', 'fallos-altos', 'nivel', 'aviso', 'ambito', 'vigilancia', 'funcion', 'whatsapp',
      'titulo', format('Fallan %s de %s envios de WhatsApp en 7 dias', v_fallos, v_enviados + v_fallos),
      'detalle', 'Mirar error_code en whatsapp_eventos: plantilla rechazada, numero invalido o saldo de Meta.');
  end if;

  return hallazgos;
end;
$fn$;

revoke all on function public.vigilancia_bd_envios() from public, anon, authenticated;
grant execute on function public.vigilancia_bd_envios() to service_role;

comment on function public.vigilancia_bd_envios() is
  'Cola de WhatsApp parada, envios sin acuse y tasa de fallos. Solo service_role. Bridge: bd-envios.mjs.';

drop policy if exists cita_fases_tenant_select on public.cita_fases;
drop policy if exists pruebas_alergia_tenant_select on public.pruebas_alergia;
drop policy if exists servicios_sugeridos_lectura on public.servicios_sugeridos;

notify pgrst, 'reload schema';
