-- Higiene de BD: lo que dejo la auditoria (H-BD.5, H-BD.14, H-BD.15, H-3.6, H-11.5).

-- 1. Una tabla de dinero no se borra en cascada. Hoy solo lo frenaba un trigger: si ese
--    trigger cae, un DELETE en cobros se lleva sus lineas en silencio (H-BD.15).
alter table public.cobro_lineas
  drop constraint cobro_lineas_cobro_id_fkey,
  add constraint cobro_lineas_cobro_id_fkey
    foreign key (cobro_id) references public.cobros (id) on delete restrict;

-- 2. Indices que son prefijo exacto de otro de la misma tabla: el ancho ya cubre sus
--    consultas y sus FK, y cada uno se paga en cada escritura (H-BD.14).
drop index if exists public.idx_cita_addons_cita;
drop index if exists public.presupuesto_conceptos_negocio_idx;
drop index if exists public.servicios_negocio_id_idx;
drop index if exists public.categorias_servicio_negocio_idx;
drop index if exists public.cita_productos_cita;
drop index if exists public.inventario_negocio;
drop index if exists public.idx_bono_sesiones_bono;
drop index if exists public.clientes_negocio_id_idx;
drop index if exists public.idx_pagos_negocio;
drop index if exists public.idx_chispa_memoria_negocio_tipo;
drop index if exists public.comisiones_cat_negocio;
drop index if exists public.idx_cierres_negocio_neg_fecha;
drop index if exists public.idx_errores_cliente_huella;

-- 3. Tabla muerta: 0 filas, 0 FK, 0 funciones, 0 llamadas. La viva es bloqueos_profesional.
drop table if exists public.bloqueos;

-- 4. Retencion tecnica. cron.job_run_details iba por 97.000 filas, vigilancia_hallazgos por
--    16.900 para 384 claves (+335/dia) y whatsapp_eventos guardaba telefonos para siempre.
create or replace function public.retencion_tecnica()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_cron bigint;
  v_hallazgos bigint;
  v_whatsapp bigint;
begin
  delete from cron.job_run_details where end_time < now() - interval '7 days';
  get diagnostics v_cron = row_count;

  -- De cada clave se conserva la ultima aparicion: el panel sabe desde cuando existe un
  -- hallazgo por el primero que ve, y lo revisado por staff no se toca.
  delete from public.vigilancia_hallazgos h
   where h.creado_en < now() - interval '30 days'
     and h.notas_staff is null
     and h.revisado_en is null
     and exists (
       select 1 from public.vigilancia_hallazgos m
        where m.clave = h.clave and m.creado_en > h.creado_en
     );
  get diagnostics v_hallazgos = row_count;

  -- 12 meses: lo mismo que conversaciones_ia. Es lo que el salon ve en su historial.
  delete from public.whatsapp_eventos where created_at < now() - interval '12 months';
  get diagnostics v_whatsapp = row_count;

  return jsonb_build_object('cron', v_cron, 'hallazgos', v_hallazgos, 'whatsapp', v_whatsapp);
end;
$$;

revoke all on function public.retencion_tecnica() from public, anon, authenticated;
grant execute on function public.retencion_tecnica() to service_role;

comment on function public.retencion_tecnica() is
  'Purga diaria de logs tecnicos y mensajes de mas de 12 meses. Cron mecha_retencion_tecnica.';

select cron.unschedule(jobid) from cron.job where jobname = 'mecha_retencion_tecnica';
select cron.schedule('mecha_retencion_tecnica', '50 4 * * *', $$select public.retencion_tecnica()$$);

-- 5. Liberar los huecos de senal impagada dependia solo de n8n (H-11.5): si n8n cae, el
--    hueco queda bloqueado. expirar_citas_sin_senal es idempotente, asi que pueden convivir.
select cron.unschedule(jobid) from cron.job where jobname = 'mecha_expirar_senales';
select cron.schedule('mecha_expirar_senales', '*/5 * * * *', $$select public.expirar_citas_sin_senal()$$);

notify pgrst, 'reload schema';
