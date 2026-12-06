begin;
do $test$
declare
  customer constant uuid := 'a8100000-0000-4000-8000-000000000001';
  privileged constant uuid := 'a8100000-0000-4000-8000-000000000002';
  unrelated constant uuid := 'a8100000-0000-4000-8000-000000000003';
  observed constant timestamptz := now();
begin
  insert into auth.users(id,email) values
    (customer,'response-customer@example.invalid'),
    (privileged,'response-admin@example.invalid'),
    (unrelated,'response-unrelated@example.invalid');
  insert into public.identity_global_roles(user_id,role) values(privileged,'admin');
  insert into auth.sessions(id,user_id) values
    ('a8200000-0000-4000-8000-000000000001',customer),
    ('a8200000-0000-4000-8000-000000000002',privileged),
    ('a8200000-0000-4000-8000-000000000003',unrelated);
  insert into auth.refresh_tokens(session_id) values('a8200000-0000-4000-8000-000000000001');
  insert into public.identity_credential_breach_sources(source,enabled,evidence_max_age_seconds)
    values('response_test',true,600);
  if has_table_privilege('service_role','public.identity_breach_response_policy','insert')
    or has_table_privilege('authenticated','public.identity_breach_response_policy','update')
    or has_function_privilege('service_role','public.identity_handle_breach_response()','execute')
    then raise exception 'runtime role can change response policy'; end if;
  if not public.identity_record_credential_breach(customer,'response_test',repeat('a',64),observed) then raise exception 'evidence a rejected'; end if;
  if not exists(select 1 from auth.sessions where user_id=customer)
    then raise exception 'default policy is not evidence-only'; end if;
  insert into public.identity_breach_response_policy(source) values('response_test');
  if not public.identity_record_credential_breach(customer,'response_test',repeat('b',64),observed) then raise exception 'evidence b rejected'; end if;
  if not exists(select 1 from auth.sessions where user_id=customer)
    then raise exception 'review policy revoked sessions'; end if;
  update public.identity_breach_response_policy set mode='revoke_customer_sessions' where source='response_test';
  if not public.identity_record_credential_breach(privileged,'response_test',repeat('c',64),observed) then raise exception 'evidence c rejected'; end if;
  if not exists(select 1 from auth.sessions where user_id=privileged)
    then raise exception 'privileged session was revoked'; end if;
  if not public.identity_record_credential_breach(customer,'response_test',repeat('d',64),observed) then raise exception 'evidence d rejected'; end if;
  if exists(select 1 from auth.sessions where user_id=customer)
    or exists(select 1 from auth.refresh_tokens where session_id='a8200000-0000-4000-8000-000000000001')
    or not exists(select 1 from auth.sessions where user_id=unrelated)
    then raise exception 'customer response scope incorrect'; end if;
  insert into auth.sessions(id,user_id) values('a8200000-0000-4000-8000-000000000004',customer);
  if not public.identity_record_credential_breach(customer,'response_test',repeat('d',64),observed) then raise exception 'replay rejected'; end if;
  if not exists(select 1 from auth.sessions where user_id=customer)
    or (select count(*) from public.identity_audit_log where user_id=customer and action='credential_breach_customer_sessions_revoked')<>1
    or (select count(*) from public.identity_audit_log where user_id in (customer,privileged) and action='credential_breach_review_required')<>2
    then raise exception 'response replay or audit failed'; end if;
end;
$test$;
rollback;
