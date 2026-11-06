-- Tres agujeros del freno anti-abuso (H-4.2, H-5.6 y uno nuevo):
--
-- 1. request_ip() cogia el PRIMER valor de x-forwarded-for, que lo pone el cliente: con
--    `X-Forwarded-For: 9.9.9.9` la BD creia que eras esa IP (probado el 6 nov 2026). Todos
--    los limites por IP del portal se saltaban con una cabecera. Ahora manda
--    cf-connecting-ip, que fija Cloudflare y no se puede falsificar.
-- 2. check_landing_rate_limit solo limitaba por IP. Con muchas IPs el gasto de OpenRouter
--    no tenia techo: se anade un tope global de 24 h, que es el cortafuegos de verdad.
-- 3. El gasto de los asistentes publicos no se registraba: chispa_auditoria exige usuario y
--    aqui no lo hay. Se apunta en el negocio ficticio '__publico__', y asi sale en el panel
--    de staff (staff_gasto_ia_resumen agrupa por negocio_id).

create or replace function public.request_ip()
returns text
language sql
stable
set search_path to 'public'
as $$
  with h as (
    select coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json as j
  )
  select coalesce(
    nullif(btrim(j->>'cf-connecting-ip'), ''),
    nullif(btrim(j->>'x-real-ip'), ''),
    nullif(btrim(split_part(coalesce(j->>'x-forwarded-for', ''), ',', 1)), ''),
    ''
  )
  from h;
$$;

comment on function public.request_ip() is
  'IP del visitante para los limites anti-abuso. cf-connecting-ip primero: x-forwarded-for lo '
  'pone el cliente y se falsifica con una cabecera.';

create or replace function public.check_landing_rate_limit(p_ip text)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_ip text := coalesce(nullif(btrim(p_ip), ''), 'unknown');
  v_count int;
  v_total int;
begin
  delete from public.landing_chat_hits where creado_en < now() - interval '24 hours';

  -- Tope global: pase lo que pase con las IPs, el gasto del dia tiene techo. 600 mensajes
  -- son ~2-3 $; el uso real de la landing son decenas al mes.
  select count(*) into v_total from public.landing_chat_hits;
  if v_total >= 600 then
    return false;
  end if;

  select count(*) into v_count
    from public.landing_chat_hits
   where ip = v_ip
     and creado_en > now() - interval '1 hour';

  if v_count >= 15 then
    return false;
  end if;

  insert into public.landing_chat_hits (ip) values (v_ip);
  return true;
end;
$$;

revoke all on function public.check_landing_rate_limit(text) from public, anon, authenticated;
grant execute on function public.check_landing_rate_limit(text) to service_role;

alter table public.chispa_auditoria alter column usuario_id drop not null;

create or replace function public.registrar_gasto_ia_publico(
  p_funcion text,
  p_modelo text,
  p_tokens_input integer,
  p_tokens_output integer,
  p_coste_usd numeric,
  p_latencia_ms integer default null,
  p_exito boolean default true
)
returns void
language sql
security definer
set search_path to 'public'
as $$
  insert into public.chispa_auditoria (
    negocio_id, usuario_id, funcion_ia, superficie, modelo, tokens_input, tokens_output,
    tokens_total, coste_usd, exito, latencia_ms
  ) values (
    '__publico__', null, p_funcion, 'publico', coalesce(p_modelo, 'ninguno'),
    coalesce(p_tokens_input, 0), coalesce(p_tokens_output, 0),
    coalesce(p_tokens_input, 0) + coalesce(p_tokens_output, 0),
    coalesce(p_coste_usd, 0), coalesce(p_exito, true), p_latencia_ms
  );
$$;

revoke all on function public.registrar_gasto_ia_publico(text, text, integer, integer, numeric, integer, boolean)
  from public, anon, authenticated;
grant execute on function public.registrar_gasto_ia_publico(text, text, integer, integer, numeric, integer, boolean)
  to service_role;

comment on function public.registrar_gasto_ia_publico(text, text, integer, integer, numeric, integer, boolean) is
  'Gasto de los asistentes sin sesion (landing, recepcionista de la demo, dudas). Solo service_role.';

notify pgrst, 'reload schema';
