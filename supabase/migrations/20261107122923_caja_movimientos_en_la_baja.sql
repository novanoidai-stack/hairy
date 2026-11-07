-- caja_movimientos entra en la baja de un salon como el resto de la caja: se conserva por obligacion
-- legal y va en la exportacion. Y, como toda tabla de un salon, deja de escribirse si caduca.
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

select pg_temp.parchear('public.baja_salon_clasificacion()',
  $t$('sesiones_caja', 'legal', true),$t$,
  $t$('sesiones_caja', 'legal', true),
    ('caja_movimientos', 'legal', true),$t$);

create trigger trg_gate_suscripcion_exige_acceso
  before insert or delete or update on public.caja_movimientos
  for each statement execute function public.exige_negocio_con_acceso();

notify pgrst, 'reload schema';
