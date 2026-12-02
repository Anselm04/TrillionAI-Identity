begin;

delete from public.identity_global_roles where role = 'owner';
insert into auth.users (id, email, email_confirmed_at, encrypted_password, is_sso_user) values
  ('89100000-0000-4000-8000-000000000001', 'owner@example.test', now(), 'fixture', false),
  ('89100000-0000-4000-8000-000000000002', 'customer@example.test', now(), 'fixture', false),
  ('89100000-0000-4000-8000-000000000003', 'unconfirmed@example.test', null, 'fixture', false),
  ('89100000-0000-4000-8000-000000000004', 'sso@example.test', now(), 'fixture', true),
  ('89100000-0000-4000-8000-000000000005', 'nopassword@example.test', now(), '', false);
insert into public.identity_global_roles (user_id, role) values
  ('89100000-0000-4000-8000-000000000001', 'owner');
insert into auth.sessions (id, user_id) values
  ('89200000-0000-4000-8000-000000000001', '89100000-0000-4000-8000-000000000001');

create function public.identity_ci_block_password_recovery_audit() returns trigger
language plpgsql as $trigger$
begin
  if new.action = 'customer_password_recovery_authorized' then
    raise exception using errcode = 'P5001', message = 'simulated audit failure';
  end if;
  return new;
end
$trigger$;
create trigger identity_ci_block_password_recovery_audit
before insert on public.identity_audit_log
for each row execute function public.identity_ci_block_password_recovery_audit();

do $test$
declare
  owner_id constant uuid := '89100000-0000-4000-8000-000000000001';
  customer_id constant uuid := '89100000-0000-4000-8000-000000000002';
  owner_session constant uuid := '89200000-0000-4000-8000-000000000001';
  ineligible uuid;
begin
  if has_function_privilege('anon',
      'public.identity_authorize_customer_password_recovery(uuid,uuid,uuid)', 'execute')
    or has_function_privilege('authenticated',
      'public.identity_authorize_customer_password_recovery(uuid,uuid,uuid)', 'execute') then
    raise exception 'unsafe recovery authorization grants';
  end if;

  set local role service_role;
  foreach ineligible in array array[owner_id,
    '89100000-0000-4000-8000-000000000003'::uuid,
    '89100000-0000-4000-8000-000000000004'::uuid,
    '89100000-0000-4000-8000-000000000005'::uuid] loop
    if public.identity_authorize_customer_password_recovery(owner_id, owner_session, ineligible) is not null then
      raise exception 'ineligible customer was authorized';
    end if;
  end loop;
  if public.identity_authorize_customer_password_recovery(customer_id, owner_session, owner_id) is not null
    or public.identity_authorize_customer_password_recovery(owner_id, customer_id, customer_id) is not null then
    raise exception 'invalid actor or session authorized';
  end if;
  begin
    perform public.identity_authorize_customer_password_recovery(owner_id, owner_session, customer_id);
    raise exception 'audit failure did not prevent recovery authorization';
  exception when sqlstate 'P5001' then
    null;
  end;
  reset role;

  drop trigger identity_ci_block_password_recovery_audit on public.identity_audit_log;
  set local role service_role;
  if public.identity_authorize_customer_password_recovery(owner_id, owner_session, customer_id)
    is distinct from 'customer@example.test' then
    raise exception 'verified customer address was not returned to service role';
  end if;
  reset role;

  if (select count(*) from public.identity_audit_log
    where user_id = owner_id and subject_user_id = customer_id
      and action = 'customer_password_recovery_authorized') <> 1 then
    raise exception 'recovery authorization audit event is missing';
  end if;
end
$test$;

rollback;
