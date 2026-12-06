begin;

do $test$
declare
  child constant uuid := 'f160baa5-e81e-4a6b-83c5-ebc4d34ab644';
  adult constant uuid := 'a13a373d-83a8-4af2-b382-57286717725b';
  adult_session uuid := gen_random_uuid();
  child_hash constant text := encode(sha256(convert_to('child-eligibility@example.invalid','UTF8')),'hex');
  adult_hash constant text := encode(sha256(convert_to('adult-eligibility@example.invalid','UTF8')),'hex');
begin
  insert into auth.users(id,email,email_confirmed_at) values(adult,'adult-eligibility@example.invalid',now());
  insert into auth.sessions(id,user_id) values(adult_session,adult);
  if not public.identity_session_active(adult,adult_session) then raise exception 'default policy blocked a user'; end if;
  insert into public.identity_account_eligibility_policy(policy_version,allow_minors) values('fixture-v1',false);
  if public.identity_session_active(adult,adult_session) then raise exception 'existing ineligible session retained access'; end if;
  if has_function_privilege('service_role',
    'public.identity_record_account_eligibility(text,text,text,text,text,timestamptz,uuid)','execute') then
    raise exception 'application service role can approve eligibility';
  end if;
  if public.identity_record_account_eligibility('fixture-v1',child_hash,repeat('a',64),'adult',null,now()+interval '1 day',adult) is not null then
    raise exception 'existing account was bound to a different subject';
  end if;
  perform public.identity_record_account_eligibility('fixture-v1',adult_hash,repeat('a',64),'adult',null,now()+interval '1 day',adult);
  if not public.identity_session_active(adult,adult_session) then raise exception 'approved existing account did not regain access'; end if;
  begin
    perform public.identity_record_account_eligibility('fixture-v1',child_hash,repeat('a',64),'minor',null,now()+interval '1 day',null);
    raise exception 'unapproved minor was recorded';
  exception when check_violation then null;
  end;
  perform public.identity_record_account_eligibility('fixture-v1',child_hash,repeat('a',64),'minor',repeat('b',64),now()+interval '1 day',null);
  begin
    insert into auth.users(id,email) values(child,'child-eligibility@example.invalid');
    raise exception 'adult-only policy accepted minor admission';
  exception when insufficient_privilege then null;
  end;
  update public.identity_account_eligibility_policy set allow_minors=true;
  insert into auth.users(id,email) values(child,'child-eligibility@example.invalid');
  if not public.identity_account_eligibility_active(child) then raise exception 'approved guardian admission not bound'; end if;
  update public.identity_account_eligibility_decisions set revoked_at=now() where account_id=child;
  begin
    insert into auth.sessions(id,user_id) values(gen_random_uuid(),child);
    raise exception 'revoked eligibility issued an Auth session';
  exception when insufficient_privilege then null;
  end;
  update public.identity_account_eligibility_decisions set revoked_at=now() where account_id=adult;
  begin
    update auth.sessions set refreshed_at=now() where id=adult_session;
    raise exception 'revoked eligibility renewed an Auth session';
  exception when insufficient_privilege then null;
  end;
end;
$test$;

rollback;
