begin;

insert into auth.users (id) values
  ('88100000-0000-4000-8000-000000000001'),
  ('88100000-0000-4000-8000-000000000002'),
  ('88100000-0000-4000-8000-000000000003');

delete from public.identity_global_roles where role = 'owner';
insert into public.identity_global_roles (user_id, role) values
  ('88100000-0000-4000-8000-000000000001', 'owner'),
  ('88100000-0000-4000-8000-000000000002', 'admin');

insert into auth.sessions (id, user_id) values
  ('88200000-0000-4000-8000-000000000001', '88100000-0000-4000-8000-000000000001'),
  ('88200000-0000-4000-8000-000000000002', '88100000-0000-4000-8000-000000000002'),
  ('88200000-0000-4000-8000-000000000003', '88100000-0000-4000-8000-000000000003'),
  ('88200000-0000-4000-8000-000000000004', '88100000-0000-4000-8000-000000000003');
insert into auth.refresh_tokens (session_id) values
  ('88200000-0000-4000-8000-000000000003');

create function public.identity_ci_block_customer_logout_audit() returns trigger
language plpgsql as $trigger$
begin
  if new.action = 'customer_sessions_revoked' then
    raise exception using errcode = 'P5001', message = 'simulated audit failure';
  end if;
  return new;
end
$trigger$;
create trigger identity_ci_block_customer_logout_audit
before insert on public.identity_audit_log
for each row execute function public.identity_ci_block_customer_logout_audit();

do $test$
declare
  owner_id constant uuid := '88100000-0000-4000-8000-000000000001';
  admin_id constant uuid := '88100000-0000-4000-8000-000000000002';
  customer_id constant uuid := '88100000-0000-4000-8000-000000000003';
  owner_session constant uuid := '88200000-0000-4000-8000-000000000001';
  admin_session constant uuid := '88200000-0000-4000-8000-000000000002';
begin
  if has_function_privilege('anon',
      'public.identity_owner_revoke_customer_sessions(uuid,uuid,uuid)', 'execute')
    or has_function_privilege('authenticated',
      'public.identity_owner_revoke_customer_sessions(uuid,uuid,uuid)', 'execute')
    or not has_function_privilege('service_role',
      'public.identity_owner_revoke_customer_sessions(uuid,uuid,uuid)', 'execute') then
    raise exception 'incorrect session revocation grants';
  end if;

  set local role service_role;
  if public.identity_owner_revoke_customer_sessions(admin_id, admin_session, customer_id)
    or public.identity_owner_revoke_customer_sessions(owner_id, admin_session, customer_id)
    or public.identity_owner_revoke_customer_sessions(owner_id, owner_session, owner_id)
    or public.identity_owner_revoke_customer_sessions(owner_id, owner_session, admin_id)
    or public.identity_owner_revoke_customer_sessions(owner_id, owner_session, admin_session) then
    raise exception 'unauthorized session revocation';
  end if;

  begin
    perform public.identity_owner_revoke_customer_sessions(owner_id, owner_session, customer_id);
    raise exception 'audit failure did not interrupt session revocation';
  exception when sqlstate 'P5001' then
    null;
  end;
  reset role;

  if (select count(*) from auth.sessions where user_id = customer_id) <> 2 then
    raise exception 'audit failure did not restore customer sessions';
  end if;
  drop trigger identity_ci_block_customer_logout_audit on public.identity_audit_log;

  set local role service_role;
  if not public.identity_owner_revoke_customer_sessions(owner_id, owner_session, customer_id)
    or not public.identity_owner_revoke_customer_sessions(owner_id, owner_session, customer_id) then
    raise exception 'authorized session revocation or retry failed';
  end if;
  reset role;

  if exists (select 1 from auth.sessions where user_id = customer_id)
    or (select count(*) from auth.sessions where id in (owner_session, admin_session)) <> 2
    or exists (
      select 1 from auth.refresh_tokens where session_id = '88200000-0000-4000-8000-000000000003'
    ) then raise exception 'incorrect session or refresh-token scope'; end if;

  if (select count(*) from public.identity_audit_log
    where user_id = owner_id and subject_user_id = customer_id
      and action = 'customer_sessions_revoked') <> 1 then
    raise exception 'missing or duplicate customer revocation audit event';
  end if;
end
$test$;

rollback;
