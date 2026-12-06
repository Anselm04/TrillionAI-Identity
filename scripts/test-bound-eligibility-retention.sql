begin;
do $test$
declare
  expired_account constant uuid := 'a8500000-0000-4000-8000-000000000001';
  held_account constant uuid := 'a8500000-0000-4000-8000-000000000002';
  active_account constant uuid := 'a8500000-0000-4000-8000-000000000003';
  held_decision uuid;
  removed integer;
begin
  insert into auth.users(id,email) values(expired_account,'retention-expired@example.invalid'),(held_account,'retention-held@example.invalid'),(active_account,'retention-active@example.invalid');
  insert into public.identity_account_eligibility_decisions(policy_version,email_sha256,evidence_sha256,classification,guardian_evidence_sha256,account_id,valid_until)
  values ('retention-test',repeat('a',64),repeat('b',64),'minor',repeat('c',64),expired_account,now()-interval '2 days'),
         ('retention-test',repeat('d',64),repeat('e',64),'minor',repeat('f',64),held_account,now()-interval '2 days'),
         ('retention-test',repeat('1',64),repeat('2',64),'adult',null,active_account,now()+interval '1 day');
  select decision_id into held_decision from public.identity_account_eligibility_decisions where account_id=held_account;
  insert into public.identity_eligibility_retention_holds values(held_decision);
  if public.identity_apply_bound_eligibility_retention(1)<>0 then raise exception 'default retention enabled'; end if;
  insert into public.identity_bound_eligibility_retention(keep_after_expiry_seconds) values(86400);
  if public.identity_apply_bound_eligibility_retention(1)<>0 then raise exception 'paused retention enabled'; end if;
  update public.identity_bound_eligibility_retention set paused=false;
  removed:=public.identity_apply_bound_eligibility_retention(1);
  if removed<>1 then raise exception 'incorrect retention count'; end if;
  if exists(select 1 from public.identity_account_eligibility_decisions where account_id=expired_account)
    or (select count(*) from public.identity_account_eligibility_decisions where account_id in (held_account,active_account))<>2
    or (select count(*) from auth.users where id in (expired_account,held_account,active_account))<>3
    then raise exception 'retention scope incorrect'; end if;
  if public.identity_apply_bound_eligibility_retention(1000)<>0 then raise exception 'retention ignored holds'; end if;
  if has_function_privilege('service_role','public.identity_apply_bound_eligibility_retention(integer)','execute')
    or has_table_privilege('authenticated','public.identity_eligibility_retention_holds','insert')
    then raise exception 'retention authority exposed'; end if;
end;
$test$;
rollback;
