-- Citas a domicilio (17 dic 2026)
--
-- Un profesional que va a casa de la persona no esta libre mientras va y vuelve. Hasta ahora eso
-- solo se podia apuntar en las notas, y la agenda (y el portal) ofrecian ese rato a otra cita.
--
-- Que hace:
--   * citas.domicilio + domicilio_direccion: la cita es fuera del salon, y donde.
--   * citas.traslado_antes_min / traslado_despues_min: el trayecto de ida y de vuelta. Son
--     DESPLAZAMIENTOS relativos al inicio y al fin, no instantes: si la cita se mueve, el trayecto
--     se mueve con ella sin que nadie tenga que acordarse. (Ojo: en este codigo "desplazamiento"
--     ya significa mover una cita en el tiempo; por eso esto se llama traslado.)
--   * El trayecto OCUPA al profesional: entra en citas.ventanas_ocupadas, que es de lo que vive el
--     candado citas_solape_profesional_excl. Una cita puesta encima del trayecto choca igual que
--     una puesta encima del trabajo (salvo que se marque solape_forzado, como siempre).
--   * hueco_libre() lo mira, y con el todas las vias del portal que pasan por ella (horas, dias y
--     validar_reserva). Sin esto el portal ofreceria un hueco que el candado luego rechaza con un
--     23P01: el fallo que ya documenta 20260905233000.
--
-- Lo que NO hace (a proposito, primera version):
--   * El portal no reserva a domicilio: eso lo marca el salon desde la agenda.
--   * crear_cita_publica_grupo_interna tiene su propia comprobacion y los grupos quedan fuera del
--     candado por diseño: una reserva de grupo del portal no mira el trayecto de una cita a domicilio.
--   * Ninguna funcion cambia de firma: no hay sobrecargas nuevas (bd-sobrecargas-rpc).
--
-- Las filas que ya existen no cambian: domicilio=false y traslados a 0 dejan ventanas_ocupadas
-- exactamente igual que estaban.

-- ---------------------------------------------------------------------------
-- 1. Las columnas
-- ---------------------------------------------------------------------------

alter table public.citas
  add column if not exists domicilio boolean not null default false,
  add column if not exists domicilio_direccion text,
  add column if not exists traslado_antes_min integer not null default 0,
  add column if not exists traslado_despues_min integer not null default 0;

alter table public.citas
  drop constraint if exists citas_traslado_rango,
  drop constraint if exists citas_traslado_solo_domicilio,
  drop constraint if exists citas_domicilio_direccion_largo;

alter table public.citas
  add constraint citas_traslado_rango
    check (traslado_antes_min between 0 and 240 and traslado_despues_min between 0 and 240),
  -- Un trayecto sin domicilio no significa nada y bloquearia al profesional sin que se viera por que.
  add constraint citas_traslado_solo_domicilio
    check (domicilio or (traslado_antes_min = 0 and traslado_despues_min = 0)),
  add constraint citas_domicilio_direccion_largo
    check (domicilio_direccion is null or char_length(domicilio_direccion) <= 300);

comment on column public.citas.domicilio is
  'La cita es fuera del salon (en casa de la persona). La marca el salon desde la agenda; el portal no reserva a domicilio.';
comment on column public.citas.domicilio_direccion is
  'Donde es la cita a domicilio. Dato personal: misma RLS que la cita.';
comment on column public.citas.traslado_antes_min is
  'Minutos de trayecto ANTES del inicio. Ocupan al profesional (entran en ventanas_ocupadas y en hueco_libre). Relativo al inicio: se mueve con la cita.';
comment on column public.citas.traslado_despues_min is
  'Minutos de trayecto DESPUES del fin (la vuelta). Igual que traslado_antes_min.';

-- ---------------------------------------------------------------------------
-- 2. Las ventanas del trayecto
-- ---------------------------------------------------------------------------
-- Pura y sin ids: ni toca la regla del parametro ni puede crear sobrecargas.

create or replace function public.ventanas_traslado(
  p_inicio  timestamptz,
  p_fin     timestamptz,
  p_antes   integer,
  p_despues integer
)
returns tstzmultirange
language sql
stable
set search_path to 'public'
as $function$
  select coalesce(range_agg(t.r), '{}'::tstzmultirange)
    from (
      select tstzrange(p_inicio - make_interval(mins => p_antes), p_inicio) as r
       where coalesce(p_antes, 0) > 0
      union all
      select tstzrange(p_fin, p_fin + make_interval(mins => p_despues))
       where coalesce(p_despues, 0) > 0
    ) t;
$function$;

comment on function public.ventanas_traslado(timestamptz, timestamptz, integer, integer) is
  'El trayecto de ida y vuelta de una cita a domicilio, como multirango. Vacio, no nulo, cuando no hay trayecto.';

-- La llama el trigger de sello, que corre con el rol de quien escribe la cita.
revoke all on function public.ventanas_traslado(timestamptz, timestamptz, integer, integer) from public, anon;
grant execute on function public.ventanas_traslado(timestamptz, timestamptz, integer, integer) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. El sello suma el trayecto
-- ---------------------------------------------------------------------------
-- Con los valores de NEW: en un BEFORE la fila de la tabla todavia tiene los viejos (o no existe).

create or replace function public.citas_sellar_ventanas_ocupadas()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  -- Sin condiciones y en BEFORE a proposito: es tambien la defensa contra que
  -- alguien escriba la columna a mano para colarse por debajo del candado.
  new.ventanas_ocupadas :=
    public.ventanas_ocupadas_de_cita(new.id, new.inicio, new.fin_activa, new.fin_espera, new.fin)
    + public.ventanas_traslado(new.inicio, new.fin, new.traslado_antes_min, new.traslado_despues_min);
  return new;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 4. El resumen desde fases compara con la misma expresion
-- ---------------------------------------------------------------------------
-- Si su guarda no sumara el trayecto, cada cambio de fases de una cita a domicilio veria una
-- ocupacion "distinta" y lanzaria un UPDATE en vano (con su auditoria y su aviso).
-- De paso, los argumentos de ventanas_ocupadas_de_cita van en su orden (inicio, fin_activa,
-- fin_espera, fin): antes iban (ini, fin, fa, fe). Con fases de trabajo daba igual, porque esas
-- mandan sobre las cuatro marcas; sin ellas, la guarda comparaba contra una ocupacion mal armada.

create or replace function public.resumir_citas_desde_fases()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  -- Profundidad 1 = escritura del usuario (o de una RPC a pelo). Profundidad 2
  -- = fases recien sembradas por seed/resync: se resumen. 3 o mas = eco: nunca.
  if pg_trigger_depth() > 2 then
    return null;
  end if;

  -- Postgres no admite tablas de transicion en triggers multi-evento, asi que
  -- son tres triggers (insert/update/delete) sobre esta misma funcion y el
  -- FROM se resuelve por TG_OP con EXECUTE: una tabla de transicion que no
  -- existe para el evento no se puede nombrar en SQL estatico.
  execute format(
    'update public.citas c
        set inicio     = r.ini,
            fin        = r.fin,
            fin_activa = r.fa,
            fin_espera = r.fe
       from (
         select f.cita_id,
                min(f.inicio)                                        as ini,
                max(f.fin)                                           as fin,
                coalesce(min(f.inicio) filter (where f.tipo = %L),
                         max(f.fin))                                 as fa,
                coalesce(min(f.fin)    filter (where f.tipo = %L),
                         max(f.fin))                                 as fe
           from public.cita_fases f
          where f.cita_id in (%s)
          group by f.cita_id
       ) r
      where c.id = r.cita_id
        -- Si no cambia nada, no se toca la cita: cada UPDATE dispararia
        -- audit/notify por un reposo que solo se ha cronometrado, no movido.
        -- Pero "nada" incluye la ocupacion: la frontera del segundo reposo se
        -- mueve sin que ninguna de las 4 marcas se entere, y el candado vive de
        -- esa columna. Con el trayecto incluido, que es lo que sella el trigger.
        and ((c.inicio, c.fin, c.fin_activa, c.fin_espera)
               is distinct from (r.ini, r.fin, r.fa, r.fe)
          or c.ventanas_ocupadas
               is distinct from (public.ventanas_ocupadas_de_cita(c.id, r.ini, r.fa, r.fe, r.fin)
                                 + public.ventanas_traslado(r.ini, r.fin, c.traslado_antes_min, c.traslado_despues_min)))',
    'reposo', 'reposo',
    case tg_op
      when 'INSERT' then 'select cita_id from insertadas'
      when 'DELETE' then 'select cita_id from borradas'
      else               'select cita_id from insertadas union select cita_id from borradas'
    end);

  return null;
end;
$function$;

comment on function public.resumir_citas_desde_fases() is
  'Spec 1 paso 4: resumen de las 4 marcas de citas desde SUS fases. fin_activa = inicio del PRIMER reposo, fin_espera = fin del PRIMER reposo (migracion 20260904151604 §5, no la formula literal de la spec). Trinquete: solo propaga a profundidad de trigger <= 2; el eco del 30 ago es estructuralmente imposible. Desde el 5 sep dispara tambien cuando cambia la OCUPACION sin cambiar las marcas (mover la frontera del segundo reposo), porque de ese UPDATE cuelga el sello de citas.ventanas_ocupadas y de esa columna cuelga el candado de solapes. Desde el 17 dic la ocupacion incluye el trayecto de las citas a domicilio. Si se borran todas las fases de una cita, la cita no se toca (no hay resumen que calcular).';

-- ---------------------------------------------------------------------------
-- 5. El hueco mira el trayecto
-- ---------------------------------------------------------------------------
-- Bloque aparte y no dentro del primero: aquel prefiltra por [inicio, fin] de cada cita y, sin
-- aprovechar reposos, compara contra ese tramo entero. El trayecto vive FUERA de [inicio, fin],
-- asi que ahi no se veria nunca. Se compara contra el TRABAJO de la candidata (p_rangos), igual
-- que el resto: su reposo puede caer sobre el trayecto de otra.

create or replace function public.hueco_libre(
  p_prof uuid, p_inicio timestamptz, p_rangos int4range[], p_total int,
  p_aprovecha boolean, p_margen int, p_excluir uuid default null)
returns boolean
language sql
stable
set search_path to 'public'
as $fn$
  select not exists (
    select 1
      from public.citas c
     cross join lateral public.ventanas_activas_cita(c.id, c.inicio, c.fin_activa, c.fin_espera, c.fin) v
     cross join unnest(p_rangos) n(rango)
     where c.profesional_id = p_prof
       and c.estado in ('pendiente', 'confirmada')
       and c.id is distinct from p_excluir
       and c.inicio < p_inicio + make_interval(mins => p_total)
       and c.fin > p_inicio
       and case when p_aprovecha
             then v.desde - case when v.desde > c.inicio then make_interval(mins => p_margen) else interval '0' end
             else c.inicio end < p_inicio + make_interval(mins => upper(n.rango))
       and case when p_aprovecha then v.hasta else c.fin end > p_inicio + make_interval(mins => lower(n.rango))
  )
  and not exists (
    select 1
      from public.citas c
     cross join unnest(p_rangos) n(rango)
     where c.profesional_id = p_prof
       and c.domicilio
       and c.estado in ('pendiente', 'confirmada')
       and c.id is distinct from p_excluir
       and (c.traslado_antes_min > 0 or c.traslado_despues_min > 0)
       and c.inicio - make_interval(mins => c.traslado_antes_min) < p_inicio + make_interval(mins => p_total)
       and c.fin + make_interval(mins => c.traslado_despues_min) > p_inicio
       and public.ventanas_traslado(c.inicio, c.fin, c.traslado_antes_min, c.traslado_despues_min)
           && tstzrange(p_inicio + make_interval(mins => lower(n.rango)),
                        p_inicio + make_interval(mins => upper(n.rango)))
  )
  and not exists (
    select 1 from public.bloqueos_profesional b
     where b.profesional_id = p_prof
       and b.inicio < p_inicio + make_interval(mins => p_total)
       and b.fin > p_inicio
  );
$fn$;

-- Igual que en 20261106202318: se fia de su parametro a proposito, solo la llaman otras definer.
revoke all on function public.hueco_libre(uuid, timestamptz, int4range[], int, boolean, int, uuid) from public, anon, authenticated;
grant execute on function public.hueco_libre(uuid, timestamptz, int4range[], int, boolean, int, uuid) to service_role;

-- ---------------------------------------------------------------------------------------------
-- 5. La direccion es un dato personal: se borra con lo demas al anonimizar a una persona o al
--    dar de baja un salon. Mismo cuerpo que el desplegado (leido de produccion el 17 dic), con
--    domicilio_direccion anadida. Los minutos de trayecto se quedan: no identifican a nadie y
--    son los que explican por que la agenda estuvo ocupada.
-- ---------------------------------------------------------------------------------------------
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
  -- libre, su formula y la direccion a la que se fue, no.
  update citas set
    notas = null,
    formula_producto = null,
    formula_tono = null,
    formula_tiempo_min = null,
    formula_resultado = null,
    formula_notas = null,
    domicilio_direccion = null
  where negocio_id = p_negocio_id
    and (p_cliente_id is null or cliente_id = p_cliente_id)
    and (notas is not null or formula_producto is not null or formula_tono is not null
         or formula_tiempo_min is not null or formula_resultado is not null
         or formula_notas is not null or domicilio_direccion is not null);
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
    sensibilidades_cuero = null, canal_preferido = null, idioma = null, como_nos_conocio = null,
    bloqueo_motivo = null, etiquetas = '{}',
    consiente_ia = false, consiente_ia_origen = null, consiente_ia_fecha = null,
    updated_at = now()
  where negocio_id = p_negocio_id
    and (p_cliente_id is null or id = p_cliente_id);

  return v_citas;
end;
$fn$;

notify pgrst, 'reload schema';
