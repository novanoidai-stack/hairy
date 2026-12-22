-- Una llamada que se juega algo no se atiende con filtros (22 dic 2026)
--
-- Que pasaba. PostgREST mete los filtros de la direccion (?campo=eq.x) en la misma sentencia que la llamada a la
-- funcion. Con un filtro escrito para romperse solo cuando el resultado no es el que se busca, la peticion da error
-- y se deshace ENTERA, tambien el intento que acaba de apuntar el limite. Asi se podia probar un PIN detras de otro
-- sin llegar nunca al tope de seis: comprobado en la copia, con la sesion de alguien del equipo.
--
-- Que hace esto. exige_peticion_limpia() se niega si la peticion trae un filtro o una conversion. La llaman las
-- funciones en las que deshacer segun lo que salga da ventaja: adivinar un secreto o jugarse algo al azar. Ni la web
-- ni el programa ponen nunca un filtro en una llamada a una funcion, asi que nadie nota nada.
--
-- Regla: una funcion nueva que sortee algo, o que compruebe un PIN o un codigo corto, la llama en su primera linea.

create function public.exige_peticion_limpia()
returns void
language plpgsql
stable
set search_path to 'public'
as $function$
begin
  -- authenticator es con quien entra PostgREST. Un filtro solo se puede escribir en SQL con una de estas palabras;
  -- lo que manda quien llama va aparte, como dato, y no aparece aqui.
  if session_user = 'authenticator' and current_query() ~* '\m(where|having|case|cast)\M' then
    raise exception 'peticion_no_valida' using errcode = '22023',
      hint = 'Esta llamada no admite filtros.';
  end if;
end;
$function$;
comment on function public.exige_peticion_limpia() is
  'Se niega a seguir si la llamada trae filtros: con ellos se puede deshacer segun el resultado, y con eso el limite de intentos no cuenta.';
revoke all on function public.exige_peticion_limpia() from public, anon, authenticated;
grant execute on function public.exige_peticion_limpia() to service_role;

-- Se parchea el cuerpo DESPLEGADO, y si no aparece el texto esto falla y se ve.
create or replace function pg_temp.parchear(p_firma regprocedure, p_busca text, p_pone text)
returns void
language plpgsql
as $$
declare
  v_def text := pg_get_functiondef(p_firma);
  v_nuevo text := replace(v_def, p_busca, p_pone);
begin
  if v_nuevo = v_def then
    raise exception 'parchear: no aparece el texto en %: %', p_firma, left(p_busca, 80);
  end if;
  execute v_nuevo;
end;
$$;

select pg_temp.parchear('public.verificar_pin_propietario(text)',
  $t$  if not public.check_rate_limit('pin_salon', v_negocio, 6, 10) then$t$,
  $t$  perform public.exige_peticion_limpia();
  if not public.check_rate_limit('pin_salon', v_negocio, 6, 10) then$t$);

-- Y que no se olvide: la vigilancia de cada seis horas mira el cuerpo desplegado de lo que compara un PIN o sortea.
select pg_temp.parchear('public.vigilancia_bd_ecosistema()',
  $t$end;
$function$$t$,
  $t$
  return query
  select
    'bd/peticion-con-filtro-' || p.proname,
    'bloqueante',
    'cuentas',
    p.proname || '() se puede deshacer segun lo que conteste',
    'Compara un PIN o un codigo corto, o sortea algo, y no llama a exige_peticion_limpia(). Con un filtro en la '
    'direccion la peticion falla cuando el resultado no gusta, se deshace entera y el limite de intentos no cuenta: '
    'se puede probar hasta acertar. Se arregla con `perform public.exige_peticion_limpia();` en su primera linea.'
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prokind = 'f'
     and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))
     and (p.prosrc ~* '=\s*(extensions\.)?crypt\(' or p.prosrc ~ 'club_azar\(' or p.proname = 'club_usar_codigo')
     and p.prosrc !~ 'exige_peticion_limpia\(\)';
end;
$function$$t$);
