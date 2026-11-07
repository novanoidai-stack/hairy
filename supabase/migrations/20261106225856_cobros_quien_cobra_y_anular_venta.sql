-- Quien ha cobrado, y anular tambien lo que no viene de una cita.
--
-- Un dueno que mira su caja por la manana pregunta dos cosas que hoy no tienen respuesta:
--
--   * Quien hizo este cobro, este descuento o esta anulacion. cobros guarda al profesional que
--     atendio, no a quien estaba en el mostrador. cerrada_por y abierta_por ya existen en
--     sesiones_caja: faltaba lo mismo en cada cobro. En un salon de acceso compartido sera la cuenta
--     del salon, no la persona: la identidad activa vive en el dispositivo.
--   * anular_cobro va por cita, asi que una venta suelta mal cobrada no tenia arreglo.
--
-- El default se evalua al insertar, dentro de la RPC definer: auth.uid() sigue siendo quien llama.
-- Las filas de antes quedan en null y nadie se inventa quien las cobro.

alter table public.cobros
  add column if not exists cobrado_por uuid default auth.uid() references public.profiles(id) on delete set null;

comment on column public.cobros.cobrado_por is 'Cuenta que registro el cobro. Null en los cobros anteriores a esta columna y en los que entran por webhook.';

-- Mismo contrato que anular_cobro, pero por id y solo para lo que no tiene cita ni pasarela.
create or replace function public.anular_venta(p_cobro_id uuid, p_motivo text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_neg text;
  v_role text;
  v_nombre text;
  v_cobro public.cobros;
  v_motivo text := btrim(coalesce(p_motivo, ''));
begin
  select negocio_id, role, nombre into v_neg, v_role, v_nombre
    from public.profiles where id = auth.uid();

  if v_neg is null or v_role not in ('owner', 'admin', 'direccion') then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;

  if length(v_motivo) < 3 then
    return jsonb_build_object('ok', false, 'error', 'motivo_requerido');
  end if;

  select * into v_cobro from public.cobros where id = p_cobro_id and estado = 'completado';
  if not found or v_cobro.negocio_id <> v_neg then
    return jsonb_build_object('ok', false, 'error', 'cobro_no_encontrado');
  end if;
  if v_cobro.cita_id is not null then
    return jsonb_build_object('ok', false, 'error', 'usa_anular_cobro');
  end if;
  if v_cobro.idempotency_key like 'pago:%' then
    return jsonb_build_object('ok', false, 'error', 'usa_reembolso');
  end if;

  perform set_config('mecha.cobro_ctx', '1', true);
  update public.cobros set estado = 'anulado' where id = v_cobro.id;
  perform set_config('mecha.cobro_ctx', '', true);

  -- OJO: auditoria_registros tiene un CHECK cerrado de modulos: una anulacion es 'caja'.
  begin
    insert into public.auditoria_registros (
      negocio_id, usuario_id, usuario_nombre, modulo, tipo_evento, detalles
    ) values (
      v_neg, auth.uid(), coalesce(v_nombre, 'Sistema'), 'caja', 'anulacion_cobro',
      jsonb_build_object(
        'cobro_id', v_cobro.id,
        'total_cents', v_cobro.total_cents,
        'metodo', v_cobro.metodo,
        'origen', v_cobro.origen,
        'cobrado_at', v_cobro.cobrado_at,
        'estado_anterior', 'completado',
        'estado_nuevo', 'anulado',
        'motivo', v_motivo
      )
    );
  exception when others then
    raise warning 'auditoria caja: no se registro la anulacion de % (%)', v_cobro.id, sqlerrm;
  end;

  return jsonb_build_object('ok', true);
end;
$function$;

revoke all on function public.anular_venta(uuid, text) from public, anon;
grant execute on function public.anular_venta(uuid, text) to authenticated;
