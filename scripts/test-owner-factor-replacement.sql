begin;

delete from public.identity_global_roles where role='owner';
insert into auth.users(id) values
  ('c0000000-0000-4000-8000-000000000001'), ('c0000000-0000-4000-8000-000000000002');
insert into public.identity_global_roles(user_id,role) values ('c0000000-0000-4000-8000-000000000001','owner');

do $test$
declare
  owner_id constant uuid := 'c0000000-0000-4000-8000-000000000001';
  other_id constant uuid := 'c0000000-0000-4000-8000-000000000002';
  designated constant uuid := 'c0000000-0000-4000-8000-000000000011';
  old_session constant uuid := 'c0000000-0000-4000-8000-000000000012';
  unrelated constant uuid := 'c0000000-0000-4000-8000-000000000013';
  old_factor constant uuid := 'c0000000-0000-4000-8000-000000000021';
  replacement constant uuid := 'c0000000-0000-4000-8000-000000000022';
  issuer constant text := 'https://identity.example/auth/v1';
  digest constant text := repeat('c',64);
  enrollment uuid;
  ticket public.identity_owner_recovery_challenges;
  principal text;
begin
  foreach principal in array array['anon','authenticated','service_role','supabase_auth_admin'] loop
    if has_function_privilege(principal,'public.identity_issue_owner_replacement(uuid,uuid,uuid,text,text)','execute')
       or has_function_privilege(principal,'public.identity_start_owner_replacement(uuid)','execute')
       or has_function_privilege(principal,'public.identity_finish_owner_replacement(uuid,uuid)','execute')
       or has_table_privilege(principal,'public.identity_owner_replacements','select,insert,update,delete') then
      raise exception 'unexpected recovery privileges for %', principal;
    end if;
  end loop;

  insert into auth.sessions(id,user_id,aal) values
    (designated,owner_id,'aal1'),(old_session,owner_id,'aal2'),(unrelated,other_id,'aal1');
  insert into auth.mfa_factors(id,user_id,factor_type,status) values (old_factor,owner_id,'totp','verified');
  enrollment := public.identity_set_owner_recovery_enrollment(owner_id,null,repeat('a',64),repeat('b',64));
  if enrollment is null then raise exception 'enrollment failed'; end if;

  if (public.identity_issue_owner_replacement(owner_id,enrollment,old_session,issuer,digest)).id is not null
     or (public.identity_issue_owner_replacement(owner_id,enrollment,unrelated,issuer,digest)).id is not null then
    raise exception 'replacement accepted an AAL2 or another account session';
  end if;
  update auth.sessions set oauth_client_id = unrelated where id=designated;
  if (public.identity_issue_owner_replacement(owner_id,enrollment,designated,issuer,digest)).id is not null then
    raise exception 'replacement accepted an OAuth client session';
  end if;
  update auth.sessions set oauth_client_id = null where id=designated;
  ticket := public.identity_issue_owner_replacement(owner_id,enrollment,designated,issuer,digest);
  if ticket.id is null or ticket.evidence_sha256=digest or public.identity_start_owner_replacement(ticket.id) then
    raise exception 'bound challenge missing or unverified replacement accepted';
  end if;

  if not public.identity_record_owner_recovery_proof(ticket.id,owner_id,enrollment,digest)
     or not public.identity_start_owner_replacement(ticket.id) then
    raise exception 'verified replacement did not start';
  end if;
  if public.identity_start_owner_replacement(ticket.id)
     or public.identity_session_active(owner_id,designated)
     or exists (select 1 from auth.sessions where id=old_session)
     or exists (select 1 from auth.mfa_factors where id=old_factor)
     or not public.identity_session_active(other_id,unrelated) then
    raise exception 'replay, session isolation or old factor revocation failed';
  end if;

  begin
    insert into auth.sessions(id,user_id) values (old_session,owner_id);
    raise exception 'another session entered the replacement window';
  exception when insufficient_privilege then null;
  end;

  insert into auth.mfa_factors(id,user_id,factor_type,status) values (replacement,owner_id,'totp','unverified');
  if public.identity_finish_owner_replacement(ticket.id,replacement) then
    raise exception 'unverified replacement accepted';
  end if;
  update auth.mfa_factors set status='verified' where id=replacement;
  if public.identity_finish_owner_replacement(ticket.id,replacement) then
    raise exception 'replacement accepted without provider session proof';
  end if;

  update public.identity_owner_replacements set until_at=clock_timestamp()-interval '1 second'
    where owner_user_id=owner_id;
  begin
    update auth.sessions set aal='aal2',factor_id=replacement where id=designated;
    raise exception 'expired replacement elevated the recovery session';
  exception when insufficient_privilege then null;
  end;
  if public.identity_session_active(owner_id,designated) then
    raise exception 'expired replacement opened account access';
  end if;
  update public.identity_owner_replacements set until_at=clock_timestamp()+interval '1 minute'
    where owner_user_id=owner_id;
  update auth.sessions set aal='aal2',factor_id=replacement where id=designated;
  if not public.identity_finish_owner_replacement(ticket.id,replacement) then
    raise exception 'verified provider replacement could not be finalized';
  end if;
  if public.identity_finish_owner_replacement(ticket.id,replacement)
     or exists(select 1 from auth.sessions where id=designated)
     or not exists (select 1 from auth.mfa_factors where id=replacement and status='verified') then
    raise exception 'completion did not preserve the replacement and revoke the recovery session';
  end if;
  insert into auth.sessions(id,user_id) values (old_session,owner_id);
  if not public.identity_session_active(owner_id,old_session)
     or (select count(*) from public.identity_audit_log where user_id=owner_id
         and action in ('owner_factor_replacement_started','owner_factor_replacement_completed'))<>2 then
    raise exception 'completion failed to release the session restriction or record evidence';
  end if;
end
$test$;

rollback;
