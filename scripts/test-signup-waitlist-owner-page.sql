begin;

delete from public.identity_global_roles where role='owner';
insert into auth.users(id,email,email_confirmed_at) values
  ('89600000-0000-4000-8000-000000000001','owner@example.test',now()),
  ('89600000-0000-4000-8000-000000000002','admin@example.test',now());
insert into public.identity_global_roles(user_id,role) values
  ('89600000-0000-4000-8000-000000000001','owner'),
  ('89600000-0000-4000-8000-000000000002','admin');
insert into auth.sessions(id,user_id,aal) values
  ('89700000-0000-4000-8000-000000000001','89600000-0000-4000-8000-000000000001','aal2'),
  ('89700000-0000-4000-8000-000000000002','89600000-0000-4000-8000-000000000001','aal1'),
  ('89700000-0000-4000-8000-000000000003','89600000-0000-4000-8000-000000000002','aal2');
insert into public.identity_signup_waitlist_policy(enabled) values (true);
insert into public.identity_signup_admission_policy(required) values (true);
insert into public.identity_signup_waitlist(email,requested_at,expires_at,request_id) values
  ('expired@example.test',now()-interval '3 hours',now()-interval '2 hours',
     '89800000-0000-4000-8000-000000000001'),
  ('first@example.test',now()-interval '1 hour',now()+interval '1 hour',
     '89800000-0000-4000-8000-000000000002'),
  ('second@example.test',now()-interval '1 hour',now()+interval '1 hour',
     '89800000-0000-4000-8000-000000000003');

create function public.identity_ci_block_waitlist_page_audit() returns trigger
language plpgsql as $test$
begin
  if new.action='signup_waitlist_page_viewed' then
    raise exception using errcode='P5010',message='simulated audit failure';
  end if;
  return new;
end
$test$;
create trigger identity_ci_block_waitlist_page_audit
before insert on public.identity_audit_log
for each row execute function public.identity_ci_block_waitlist_page_audit();

do $test$
declare
  owner_id constant uuid := '89600000-0000-4000-8000-000000000001';
  admin_id constant uuid := '89600000-0000-4000-8000-000000000002';
  owner_session constant uuid := '89700000-0000-4000-8000-000000000001';
  aal1_session constant uuid := '89700000-0000-4000-8000-000000000002';
  admin_session constant uuid := '89700000-0000-4000-8000-000000000003';
  sig constant text := 'public.identity_owner_signup_waitlist_page(uuid,uuid,timestamptz,uuid,integer)';
  first_item record;
  second_item record;
begin
  if has_function_privilege('anon',sig,'execute')
    or has_function_privilege('authenticated',sig,'execute')
    or has_function_privilege('supabase_auth_admin',sig,'execute') then
    raise exception 'non-service role can execute waitlist review';
  end if;
  set local role service_role;
  if exists(select 1 from public.identity_owner_signup_waitlist_page(admin_id,admin_session,null,null,1))
    or exists(select 1 from public.identity_owner_signup_waitlist_page(owner_id,aal1_session,null,null,1))
    or exists(select 1 from public.identity_owner_signup_waitlist_page(owner_id,owner_session,null,null,26)) then
    raise exception 'role, AAL or page limit was bypassed';
  end if;
  begin
    perform public.identity_owner_signup_waitlist_page(owner_id,owner_session,null,null,1);
    raise exception 'read was not rejected when audit failed';
  exception when sqlstate 'P5010' then null;
  end;
  reset role;
  drop trigger identity_ci_block_waitlist_page_audit on public.identity_audit_log;
  set local role service_role;
  select * into first_item from public.identity_owner_signup_waitlist_page(owner_id,owner_session,null,null,1);
  select * into second_item from public.identity_owner_signup_waitlist_page(
    owner_id,owner_session,first_item.requested_at,first_item.request_id,1);
  if first_item.email is distinct from 'first@example.test'
    or second_item.email is distinct from 'second@example.test' then
    raise exception 'pagination did not isolate ordered unexpired records';
  end if;
  reset role;

  if (select count(*) from public.identity_audit_log where user_id=owner_id and action='signup_waitlist_page_viewed') <> 2 then
    raise exception 'page audit was not scoped to the owner and successful results';
  end if;
end
$test$;

rollback;
