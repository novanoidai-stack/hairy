-- El tipo de un error se deducia de mensaje + pila. La pila son rutas de chunks y numeros
-- de linea: "entry-...js:403:989" casaba con '403' y un fallo de la caja (removeChild por el
-- traductor de Chrome) entraba como 'creditos', que el panel de staff pinta como critico.
-- Ahora solo el mensaje, y 402/403 solo como numero suelto. Misma regla en
-- lib/reportarError.ts y lib/errores.ts.
-- Aplicada en produccion el 1 dic 2026 (version 20261201124926). Los grants no cambian:
-- CREATE OR REPLACE conserva los de la funcion (anon la llama desde el portal publico).
CREATE OR REPLACE FUNCTION public.registrar_error_cliente(p_mensaje text, p_ruta text DEFAULT NULL::text, p_pila text DEFAULT NULL::text, p_origen text DEFAULT 'app'::text, p_navegador text DEFAULT NULL::text, p_tipo text DEFAULT 'excepcion'::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_ip        text := public.request_ip();
  v_mensaje   text := left(btrim(coalesce(p_mensaje, '')), 500);
  v_ruta      text := left(coalesce(p_ruta, ''), 200);
  v_origen    text := lower(coalesce(p_origen, 'app'));
  v_tipo      text := lower(coalesce(p_tipo, 'excepcion'));
  v_lower_msg text;
  v_negocio   text := public.my_negocio_id_text();
  v_slug      text;
begin
  if v_mensaje = '' then return; end if;

  v_lower_msg := lower(v_mensaje);
  if v_tipo in ('excepcion', 'operativo') then
    if v_lower_msg ~* 'key limit|\m40[23]\M|quota|credits?|insufficient_quota|balance|payment required|billing' then
      v_tipo := 'creditos';
    elsif v_lower_msg ~* 'openrouter|chispa|model_not_found|edge function|tokens|completions' then
      v_tipo := 'ia';
    elsif v_lower_msg ~* 'failed to fetch|networkerror|fetch failed|err_network|timeout|connection' then
      v_tipo := 'red';
    end if;
  end if;

  if v_origen not in ('app', 'portal', 'landing', 'marketplace', 'edge_function') then
    v_origen := 'app';
  end if;
  if v_tipo not in ('excepcion', 'operativo', 'ia', 'creditos', 'red') then
    v_tipo := 'excepcion';
  end if;

  if v_negocio is null and v_ruta <> '' then
    v_slug := nullif(lower(btrim((regexp_match(v_ruta, '^(?:/app)?/(?:r|resena)/([A-Za-z0-9_-]{1,60})'))[1])), '');
    if v_slug is not null then
      select np.negocio_id into v_negocio
        from public.negocio_portal np where lower(np.slug) = v_slug limit 1;
      if v_negocio is not null then
        v_origen := 'portal';
      end if;
    end if;
  end if;

  if v_ip <> '' and not public.check_rate_limit('errores_cliente', v_ip, 40, 60) then
    return;
  end if;

  insert into public.errores_cliente (
    negocio_id, user_id, origen, ruta, mensaje, pila, navegador, huella, tipo, estado
  )
  values (
    v_negocio,
    auth.uid(),
    v_origen,
    v_ruta,
    v_mensaje,
    left(coalesce(p_pila, ''), 2000),
    left(coalesce(p_navegador, ''), 200),
    md5(v_mensaje || coalesce(left(p_ruta, 200), '')),
    v_tipo,
    'nuevo'
  );
end;
$function$;

-- Los que entraron como 'creditos' solo por la pila vuelven a su tipo segun el mensaje
-- (los 16 que habia eran el mismo removeChild de la caja).
update public.errores_cliente
   set tipo = case
     when lower(mensaje) ~* 'openrouter|chispa|model_not_found|edge function|tokens|completions' then 'ia'
     when lower(mensaje) ~* 'failed to fetch|networkerror|fetch failed|err_network|timeout|connection' then 'red'
     else 'excepcion'
   end
 where tipo = 'creditos'
   and lower(mensaje) !~* 'key limit|\m40[23]\M|quota|credits?|insufficient_quota|balance|payment required|billing';
