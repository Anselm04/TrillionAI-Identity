begin;

delete from public.identity_global_roles where role = 'owner';
insert into auth.users (id, email, email_confirmed_at, is_sso_user) values
  ('89300000-0000-4000-8000-000000000001','owner@example.test',now(),false),
  ('89300000-0000-4000-8000-000000000002','customer@example.test',now(),false),
  ('89300000-0000-4000-8000-000000000003','unverified@example.test',null,false),
  ('89300000-0000-4000-8000-000000000004','operator@example.test',now(),false);
insert into public.identity_global_roles (user_id, role) values
  ('89300000-0000-4000-8000-000000000001','owner'),
  ('89300000-0000-4000-8000-000000000004','admin');
insert into auth.sessions (id,user_id,aal) values
  ('89400000-0000-4000-8000-000000000001','89300000-0000-4000-8000-000000000001','aal2'),
  ('89400000-0000-4000-8000-000000000002','89300000-0000-4000-8000-000000000001','aal1'),
  ('89400000-0000-4000-8000-000000000004','89300000-0000-4000-8000-000000000004','aal2');
insert into auth.sessions (id,user_id,aal,not_after,oauth_client_id) values
  ('89400000-0000-4000-8000-000000000005','89300000-0000-4000-8000-000000000001','aal2',now()-interval '1 hour',null),
  ('89400000-0000-4000-8000-000000000006','89300000-0000-4000-8000-000000000001','aal2',null,'89500000-0000-4000-8000-000000000006');


create function public.identity_ci_reject_customer_lookup_audit() returns trigger
language plpgsql as $trigger$
begin
  if new.action = 'customer_lookup_confirmed' then
    raise exception using errcode = 'P5001', message = 'simulated lookup audit failure';
  end if;
  return new;
end
$trigger$;
create trigger identity_ci_reject_customer_lookup_audit before insert on public.identity_audit_log
for each row execute function public.identity_ci_reject_customer_lookup_audit();

do $test$
declare
  owner_id constant uuid := '89300000-0000-4000-8000-000000000001';
  customer_id constant uuid := '89300000-0000-4000-8000-000000000002';
  admin_id constant uuid := '89300000-0000-4000-8000-000000000004';
  owner_session constant uuid := '89400000-0000-4000-8000-000000000001';
  aal1_session constant uuid := '89400000-0000-4000-8000-000000000002';
  admin_session constant uuid := '89400000-0000-4000-8000-000000000004';
  target_fn constant text := 'public.identity_owner_lookup_customer(uuid,uuid,uuid,text)';
begin
  if has_function_privilege('anon',target_fn,'execute')
      or has_function_privilege('authenticated',target_fn,'execute')
      or has_function_privilege('supabase_auth_admin',target_fn,'execute') then
    raise exception 'lookup execute grant too broad';
  end if;
  set local role service_role;
  if public.identity_owner_lookup_customer(admin_id,admin_session,customer_id,null) is not null
      or public.identity_owner_lookup_customer(owner_id,aal1_session,customer_id,null) is not null
      or public.identity_owner_lookup_customer(owner_id,admin_session,customer_id,null) is not null
      or public.identity_owner_lookup_customer(owner_id,'89400000-0000-4000-8000-000000000005',customer_id,null) is not null
      or public.identity_owner_lookup_customer(owner_id,'89400000-0000-4000-8000-000000000006',customer_id,null) is not null
      or public.identity_owner_lookup_customer(owner_id,owner_session,customer_id,'customer@example.test') is not null then
    raise exception 'lookup accepted a disallowed caller, session, or mixed query';
  end if;
  if public.identity_owner_lookup_customer(owner_id,owner_session,admin_id,null) is not null
      or public.identity_owner_lookup_customer(owner_id,owner_session,null,'unverified@example.test') is not null
      or public.identity_owner_lookup_customer(owner_id,owner_session,null,'%@example.test') is not null then
    raise exception 'lookup selected a privileged, unverified, or wildcard email match';
  end if;
  begin
    perform public.identity_owner_lookup_customer(owner_id,owner_session,customer_id,null);
    raise exception 'lookup disclosed a result without its audit record';
  exception when sqlstate 'P5001' then
    null;
  end;
  reset role;
  drop trigger identity_ci_reject_customer_lookup_audit on public.identity_audit_log;
  set local role service_role;
  if public.identity_owner_lookup_customer(owner_id,owner_session,customer_id,null) is distinct from customer_id
      or public.identity_owner_lookup_customer(owner_id,owner_session,null,'customer@example.test') is distinct from customer_id then
    raise exception 'exact verified customer lookup failed';
  end if;
  reset role;
  delete from auth.sessions where id = owner_session;
  set local role service_role;
  if public.identity_owner_lookup_customer(owner_id,owner_session,customer_id,null) is not null then
    raise exception 'revoked session still allowed lookup';
  end if;
  reset role;
  if (select count(*) from public.identity_audit_log where user_id=owner_id
      and action='customer_lookup_confirmed' and subject_user_id=customer_id) <> 2
     or (select count(*) from public.identity_audit_log where user_id=owner_id
      and action='customer_lookup_not_confirmed' and subject_user_id is null) <> 3 then
    raise exception 'lookup audit scope changed';
  end if;
end
$test$;

rollback;
