begin;
do $test$
declare
  subject constant uuid := '81d1e5a7-2d3c-4385-85ab-23f489af4fa0';
  other constant uuid := '1e0596bb-f213-4711-bfba-92a1ea9343c1';
  digest constant text := repeat('a',64);
begin
  insert into auth.users(id,email) values(subject,'breach-subject@example.invalid'),(other,'breach-other@example.invalid');
  if public.identity_record_credential_breach(subject,'approved_test',digest,now())
    or has_function_privilege('service_role','public.identity_record_credential_breach(uuid,text,text,timestamptz)','execute') then
    raise exception 'unapproved source or runtime role could publish breach evidence';
  end if;
  insert into public.identity_credential_breach_sources(source,enabled,evidence_max_age_seconds)
    values('approved_test',true,600);
  if public.identity_record_credential_breach(subject,'approved_test',digest,now()-interval '1 day') then
    raise exception 'breach evidence accepted expired input';
  end if;
  if not public.identity_record_credential_breach(subject,'approved_test',digest,now()) then
    raise exception 'verified breach evidence was refused';
  end if;
  if not public.identity_record_credential_breach(subject,'approved_test',digest,now())
    or public.identity_record_credential_breach(other,'approved_test',digest,now())
    or (select count(*) from public.identity_audit_log where user_id=subject and action='credential_breach_evidence_recorded')<>1 then
    raise exception 'breach evidence accepted expired or conflicting input or was not audited exactly once';
  end if;
end;
$test$;
rollback;
