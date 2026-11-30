begin;

insert into auth.mfa_factors (id, user_id, factor_type, status) values
 ('81111111-1111-4111-8111-111111111111', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'totp', 'verified'),
 ('82222222-2222-4222-8222-222222222222', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'totp', 'unverified'),
 ('83333333-3333-4333-8333-333333333333', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'totp', 'verified');
insert into auth.mfa_challenges values
 ('91111111-1111-4111-8111-111111111111', '81111111-1111-4111-8111-111111111111');
insert into auth.refresh_tokens (session_id) values
 ('33333333-3333-4333-8333-333333333333'), ('11111111-1111-4111-8111-111111111111');

create function public.ci_fail_reset_audit() returns trigger language plpgsql as $fn$
begin
  if new.action = 'mfa_recovery_reset_executed' and current_setting('identity.ci_fail_reset',true) = 'on'
    then raise exception 'ci_reset_audit_failure'; end if;
  return new;
end
$fn$;
create trigger ci_fail_reset_audit before insert on public.identity_audit_log
for each row execute function public.ci_fail_reset_audit();

do $test$
declare
  claimant constant uuid := 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  owner_id constant uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  owner_session constant uuid := '11111111-1111-4111-8111-111111111111';
  admin_id constant uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  admin_session constant uuid := '22222222-2222-4222-8222-222222222222';
  case_id_to_reset uuid;
begin
  select case_id into strict case_id_to_reset from public.identity_mfa_recovery_cases
    where user_id = claimant and status = 'pending';
  if has_function_privilege('authenticated','public.identity_execute_mfa_recovery_reset(uuid,uuid,uuid)','EXECUTE')
     or has_table_privilege('service_role','public.identity_mfa_recovery_resets','INSERT')
     or public.identity_execute_mfa_recovery_reset(owner_id,owner_session,case_id_to_reset) then
    raise exception 'reset without approval';
  end if;

  if not public.identity_record_mfa_recovery_review(owner_id,owner_session,case_id_to_reset,
      'identity_evidence_sighted','in_person',repeat('a',64))
     or not public.identity_record_mfa_recovery_review(admin_id,admin_session,case_id_to_reset,
      'identity_evidence_sighted','verified_callback',repeat('b',64))
     or not public.identity_approve_mfa_recovery(owner_id,owner_session,case_id_to_reset) then
    raise exception 'unable to prepare approved case';
  end if;
  if public.identity_execute_mfa_recovery_reset(admin_id,admin_session,case_id_to_reset)
     or public.identity_execute_mfa_recovery_reset(owner_id,admin_session,case_id_to_reset) then
    raise exception 'reset with wrong role or session';
  end if;

  insert into auth.mfa_factors values
    ('84444444-4444-4444-8444-444444444444', claimant, 'phone', 'verified');
  if public.identity_execute_mfa_recovery_reset(owner_id,owner_session,case_id_to_reset) then
    raise exception 'TOTP reset accepted a different factor type';
  end if;
  delete from auth.mfa_factors where id='84444444-4444-4444-8444-444444444444';

  perform set_config('identity.ci_fail_reset','on',true);
  begin
    perform public.identity_execute_mfa_recovery_reset(owner_id,owner_session,case_id_to_reset);
    raise exception 'audit failure did not roll back';
  exception when raise_exception then
    if sqlerrm <> 'ci_reset_audit_failure' then raise; end if;
  end;
  if (select count(*) from auth.mfa_factors where user_id=claimant) <> 2
     or not exists (select 1 from auth.sessions where user_id=claimant)
     or exists (select 1 from public.identity_mfa_recovery_resets where case_id=case_id_to_reset)
     or not exists (select 1 from public.identity_mfa_recovery_cases where case_id=case_id_to_reset and status='pending') then
    raise exception 'changes survived failed audit';
  end if;

  perform set_config('identity.ci_fail_reset','off',true);
  if not public.identity_execute_mfa_recovery_reset(owner_id,owner_session,case_id_to_reset)
     or not public.identity_execute_mfa_recovery_reset(owner_id,owner_session,case_id_to_reset) then
    raise exception 'eligible reset or exact retry denied';
  end if;
  if exists (select 1 from auth.mfa_factors where user_id=claimant)
     or exists (select 1 from auth.mfa_challenges)
     or exists (select 1 from auth.sessions where user_id=claimant)
     or (select count(*) from auth.refresh_tokens) <> 1
     or not exists (select 1 from auth.mfa_factors where user_id=owner_id)
     or not exists (select 1 from auth.sessions where id=owner_session)
     or not exists (select 1 from public.identity_mfa_recovery_cases where case_id=case_id_to_reset and status='closed')
     or (select count(*) from public.identity_audit_log where action='mfa_recovery_reset_executed') <> 1 then
    raise exception 'reset did not preserve scope, audit or closure';
  end if;

  insert into auth.mfa_factors values
    ('84444444-4444-4444-8444-444444444444', claimant, 'totp', 'verified');
  insert into auth.sessions (id, user_id) values
    ('94444444-4444-4444-8444-444444444444', claimant);
  if not public.identity_execute_mfa_recovery_reset(owner_id,owner_session,case_id_to_reset)
     or not exists (select 1 from auth.mfa_factors where user_id=claimant)
     or not exists (select 1 from auth.sessions where user_id=claimant) then
    raise exception 'retry did not preserve new credentials and sessions';
  end if;
end
$test$;

rollback;
