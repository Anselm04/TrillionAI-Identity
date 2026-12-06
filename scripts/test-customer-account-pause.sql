begin;

do $test$
declare
  customer constant uuid := '8e84faec-05da-4b67-b756-ff25c412744b';
  actor uuid;
  customer_session uuid := gen_random_uuid();
  owner_session uuid := gen_random_uuid();
  hold uuid;
  result jsonb;
begin
  select user_id into actor from public.identity_global_roles where role='owner';
  if actor is null then
    actor:='7bde765d-2d74-4b60-af53-51b55daba421';
    insert into auth.users(id,email,email_confirmed_at) values(actor,'pause-owner@example.invalid',now());
    insert into public.identity_global_roles(user_id,role) values(actor,'owner');
  end if;
  insert into auth.users(id,email,email_confirmed_at) values(customer,'pause-customer@example.invalid',now());
  insert into auth.sessions(id,user_id,aal) values(customer_session,customer,'aal1'),(owner_session,actor,'aal2');
  if public.identity_customer_pause_account(customer,owner_session,'soft_deleted')
     or public.identity_customer_pause_account(actor,owner_session,'deactivated') then
    raise exception 'customer pause crossed a session or privileged account boundary';
  end if;
  if not public.identity_customer_pause_account(customer,customer_session,'soft_deleted') then
    raise exception 'customer hold rejected the verified request';
  end if;
  if exists(select 1 from auth.sessions where user_id=customer)
    or not exists(select 1 from auth.users where id=customer)
    or not exists(select 1 from public.identity_customer_suspensions where customer_id=customer and requested_disposition='soft_deleted') then
    raise exception 'reversible deletion did not revoke access and preserve account data';
  end if;
  begin
    insert into auth.sessions(id,user_id) values(gen_random_uuid(),customer);
    raise exception 'reversible deletion issued an Auth session';
  exception when insufficient_privilege then null;
  end;
  result:=public.identity_owner_customer_suspension(actor,owner_session,customer,'inspect',null);
  hold:=(result->>'suspension_id')::uuid;
  if hold is null or public.identity_owner_customer_suspension(actor,owner_session,customer,'restore',gen_random_uuid()) is not null
    or public.identity_owner_customer_suspension(actor,owner_session,customer,'restore',hold)->>'state' is distinct from 'restored' then
    raise exception 'restoration failed exact-hold checks';
  end if;
  insert into auth.sessions(id,user_id) values(gen_random_uuid(),customer);
end;
$test$;

rollback;
