begin;
create function public.ci_recovery_approval_audit_failure()
returns trigger language plpgsql as $fn$
begin
  if new.action='mfa_recovery_approved' and current_setting('identity.ci_approval_audit_failure',true)='on' then
    raise exception 'ci_approval_audit_failure';
  end if;
  return new;
end;
$fn$;
create trigger ci_recovery_approval_audit_failure before insert on public.identity_audit_log
for each row execute function public.ci_recovery_approval_audit_failure();
set local role service_role;
do $test$
declare
  claimant constant uuid := 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  owner_id constant uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  owner_session constant uuid := '11111111-1111-4111-8111-111111111111';
  admin_id constant uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  admin_session constant uuid := '22222222-2222-4222-8222-222222222222';
  case_id_to_approve uuid;
begin
  if has_function_privilege('authenticated','public.identity_approve_mfa_recovery(uuid,uuid,uuid)','EXECUTE')
     or has_table_privilege('service_role','public.identity_mfa_recovery_case_approvals','INSERT') then
    raise exception 'approval permissions are too broad';
  end if;
  select case_id into strict case_id_to_approve from public.identity_mfa_recovery_cases
    where user_id=claimant and status='pending';
  if has_function_privilege('authenticated','public.identity_preview_mfa_recovery_reset(uuid,uuid,uuid)','EXECUTE')
     or public.identity_preview_mfa_recovery_reset(owner_id,owner_session,case_id_to_approve) is not null then
    raise exception 'reset preview available without approval';
  end if;
  if public.identity_approve_mfa_recovery(owner_id,owner_session,case_id_to_approve) then
    raise exception 'approval without evidence';
  end if;
  if not public.identity_record_mfa_recovery_review(owner_id,owner_session,case_id_to_approve,
      'identity_evidence_sighted','in_person',repeat('a',64)) then
    raise exception 'owner review not recorded';
  end if;
  if public.identity_approve_mfa_recovery(owner_id,owner_session,case_id_to_approve) then
    raise exception 'approval with only the owner review';
  end if;
  if not public.identity_record_mfa_recovery_review(admin_id,admin_session,case_id_to_approve,
      'identity_evidence_sighted','verified_callback',repeat('b',64)) then
    raise exception 'independent review not recorded';
  end if;
  if public.identity_approve_mfa_recovery(admin_id,admin_session,case_id_to_approve)
     or public.identity_approve_mfa_recovery(owner_id,admin_session,case_id_to_approve) then
    raise exception 'approval accepted invalid role or session';
  end if;
  perform set_config('identity.ci_approval_audit_failure','on',true);
  begin
    perform public.identity_approve_mfa_recovery(owner_id,owner_session,case_id_to_approve);
    raise exception 'audit failure did not reject approval';
  exception when raise_exception then
    if sqlerrm <> 'ci_approval_audit_failure' then raise; end if;
  end;
  if exists(select 1 from public.identity_mfa_recovery_case_approvals where case_id=case_id_to_approve) then
    raise exception 'failed audit left an approval';
  end if;
  perform set_config('identity.ci_approval_audit_failure','off',true);
  if not public.identity_approve_mfa_recovery(owner_id,owner_session,case_id_to_approve) then
    raise exception 'eligible approval denied';
  end if;
  if public.identity_approve_mfa_recovery(owner_id,owner_session,case_id_to_approve) then
    raise exception 'active approval duplicated';
  end if;
  if not exists(select 1 from public.identity_mfa_recovery_case_approvals
    where case_id=case_id_to_approve and approved_by=owner_id and corroborated_by=admin_id
      and expires_at-approved_at=interval '30 minutes') then raise exception 'approval scope missing'; end if;
  if public.identity_preview_mfa_recovery_reset(owner_id,owner_session,case_id_to_approve) is distinct from claimant
     or public.identity_preview_mfa_recovery_reset(owner_id,admin_session,case_id_to_approve) is not null
     or public.identity_preview_mfa_recovery_reset(admin_id,admin_session,case_id_to_approve) is not null
     or public.identity_preview_mfa_recovery_reset(owner_id,owner_session,gen_random_uuid()) is not null then
    raise exception 'reset preview approval binding failed';
  end if;
  update public.identity_mfa_recovery_cases set status='closed',closed_at=now() where case_id=case_id_to_approve;
  if public.identity_preview_mfa_recovery_reset(owner_id,owner_session,case_id_to_approve) is not null then
    raise exception 'reset preview available on a closed case';
  end if;
  if not exists(select 1 from public.identity_audit_log where user_id=owner_id and action='mfa_recovery_approved') then
    raise exception 'approval audit not recorded';
  end if;
end;
$test$;
rollback;
