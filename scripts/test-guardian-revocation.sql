begin;
do $test$
declare
  child constant uuid := 'a8400000-0000-4000-8000-000000000001';
  evidence constant text := repeat('b',64);
  guardian constant text := repeat('c',64);
  address_digest constant text := encode(sha256(convert_to('guardian-revocation@example.invalid','UTF8')),'hex');
begin
  if has_function_privilege('service_role','public.identity_revoke_guardian_evidence(text)','execute')
    or has_function_privilege('authenticated','public.identity_revoke_guardian_evidence(text)','execute')
    or has_table_privilege('anon','public.identity_revoked_guardian_evidence','insert')
    then raise exception 'incorrect guardian revocation grants'; end if;
  insert into public.identity_account_eligibility_policy(policy_version,allow_minors) values('guardian-test',true);
  if public.identity_record_account_eligibility('guardian-test',address_digest,evidence,'minor',guardian,now()+interval '1 hour',null) is null
    then raise exception 'initial eligibility failed'; end if;
  insert into auth.users(id,email,email_confirmed_at) values(child,'guardian-revocation@example.invalid',now());
  if not public.identity_account_eligibility_active(child) then raise exception 'initial consent not active'; end if;
  if not public.identity_revoke_guardian_evidence(guardian) then raise exception 'revocation failed'; end if;
  if public.identity_account_eligibility_active(child) then raise exception 'revoked consent still active'; end if;
  begin
    perform public.identity_record_account_eligibility('guardian-test',address_digest,evidence,'minor',guardian,now()+interval '1 hour',child);
    raise exception 'revoked evidence replay accepted';
  exception when insufficient_privilege then null;
  end;
  if not public.identity_revoke_guardian_evidence(guardian) then raise exception 'idempotent revocation failed'; end if;
  if (select count(*) from public.identity_audit_log where user_id=child and action='guardian_evidence_revoked')<>1
    then raise exception 'incorrect revocation audit'; end if;
  if public.identity_record_account_eligibility('guardian-test',address_digest,evidence,'minor',repeat('d',64),now()+interval '1 hour',child) is null
    then raise exception 'new consent refused'; end if;
  if not public.identity_account_eligibility_active(child) then raise exception 'new consent inactive'; end if;
  if public.identity_revoke_guardian_evidence('invalid') then raise exception 'invalid digest accepted'; end if;
  if not public.identity_revoke_guardian_evidence(repeat('e',64)) then raise exception 'preemptive revocation failed'; end if;
  begin
    perform public.identity_record_account_eligibility('guardian-test',repeat('f',64),evidence,'minor',repeat('e',64),now()+interval '1 hour',null);
    raise exception 'preemptively revoked evidence accepted';
  exception when insufficient_privilege then null;
  end;
end;
$test$;
rollback;
