-- Invitar a alguien del equipo: entra en el negocio que le invita y no en uno suyo. No deja nada.
--   podman exec -i mecha-restauracion-prueba psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -q < supabase/tests/invitacion_de_equipo.sql
begin;
do $prueba$
declare
  v_negocio text;
  v_plan text;
  v_id uuid := gen_random_uuid();
  v_alta uuid := gen_random_uuid();
  r record;
begin
  select p.negocio_id, p.plan into v_negocio, v_plan from public.profiles p
   where p.role = 'owner' and p.plan <> 'free' and p.negocio_id <> 'demo_salon_001' order by p.created_at limit 1;

  -- En el orden de GoTrue: primero la cuenta, sin `invited_at`, y despues se lo apunta.
  insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values (v_id, 'authenticated', 'authenticated', 'invitado.prueba@ejemplo.test', '{"nombre":"Invitado","invitado_al_equipo":true}', now(), now());
  update auth.users set invited_at = now() where id = v_id;
  if exists (select 1 from public.profiles where id = v_id) then raise exception 'a quien se invita le ha nacido un negocio propio'; end if;

  -- Lo que escribe despues crear-acceso-empleado.
  insert into public.profiles (id, email, nombre, negocio_id, role, plan, ia_nivel)
  values (v_id, 'invitado.prueba@ejemplo.test', 'Invitado', v_negocio, 'employee', v_plan, 'ninguna')
  on conflict (id) do update set negocio_id = excluded.negocio_id, role = excluded.role, plan = excluded.plan;
  select p.negocio_id, p.role, p.plan into r from public.profiles p where p.id = v_id;
  if r.negocio_id is distinct from v_negocio or r.role <> 'employee' or r.plan is distinct from v_plan then
    raise exception 'no ha entrado en el negocio que le invita: %', r;
  end if;

  -- Quien se da de alta por su cuenta sigue naciendo con el suyo.
  insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values (v_alta, 'authenticated', 'authenticated', 'alta.prueba@ejemplo.test', '{"nombre":"Alta","salon":"Salon Prueba"}', now(), now());
  select p.negocio_id, p.role, p.plan, p.suscripcion_estado into r from public.profiles p where p.id = v_alta;
  if r.role is distinct from 'owner' or r.negocio_id is null or r.negocio_id = v_negocio or r.suscripcion_estado is distinct from 'prueba' then
    raise exception 'el alta normal ya no crea su negocio: %', r;
  end if;
  raise notice 'invitacion de equipo: bien';
end;
$prueba$;
rollback;
