begin;
delete from public.identity_global_roles where role = 'owner';
insert into auth.users(id) values
  ('bc001000-0000-4000-8000-000000000001'),
  ('bc001000-0000-4000-8000-000000000002');
insert into public.identity_global_roles(user_id,role) values
  ('bc001000-0000-4000-8000-000000000001','owner'),
  ('bc001000-0000-4000-8000-000000000002','admin');

create function public.identity_ci_block_lifecycle_audit() returns trigger
language plpgsql as $trigger$
begin
  if new.action in ('owner_recovery_rotated', 'owner_recovery_revoked', 'owner_recovery_challenge_issued') then
    raise exception using errcode = 'P5002', message = 'simulated lifecycle audit failure';
  end if;
  return new;
end
$trigger$;

do $test$
declare
  owner_id constant uuid := 'bc001000-0000-4000-8000-000000000001';
  admin_id constant uuid := 'bc001000-0000-4000-8000-000000000002';
  issuer constant text := 'https://identity.example/auth/v1';
  initial_id uuid;
  rotated_id uuid;
  challenge public.identity_owner_recovery_challenges;
  principal text;
begin
  foreach principal in array array['anon','authenticated','service_role','supabase_auth_admin'] loop
    if has_function_privilege(principal,'public.identity_set_owner_recovery_enrollment(uuid,uuid,text,text)','execute')
       or has_function_privilege(principal,'public.identity_revoke_owner_recovery_enrollment(uuid,uuid)','execute')
       or has_function_privilege(principal,'public.identity_issue_owner_recovery_challenge(uuid,uuid,text,text)','execute') then
      raise exception 'runtime principal % has lifecycle privileges', principal;
    end if;
  end loop;

  if public.identity_set_owner_recovery_enrollment(admin_id,null,repeat('a',64),repeat('b',64)) is not null
     or public.identity_set_owner_recovery_enrollment(owner_id,null,repeat('a',64),repeat('a',64)) is not null
     or public.identity_set_owner_recovery_enrollment(owner_id,null,'malformed',repeat('b',64)) is not null then
    raise exception 'invalid enrollment accepted';
  end if;
  initial_id := public.identity_set_owner_recovery_enrollment(owner_id,null,repeat('a',64),repeat('b',64));
  if initial_id is null
     or public.identity_set_owner_recovery_enrollment(owner_id,null,repeat('0',64),repeat('b',64)) is not null
     or public.identity_set_owner_recovery_enrollment(owner_id,initial_id,repeat('a',64),repeat('b',64)) is not null
     or public.identity_set_owner_recovery_enrollment(owner_id,initial_id,repeat('b',64),repeat('a',64)) is not null then
    raise exception 'enrollment did not enforce generation, replay and custody boundaries';
  end if;

  challenge := public.identity_issue_owner_recovery_challenge(owner_id,initial_id,issuer,repeat('c',64));
  if challenge.id is null or challenge.owner_user_id is distinct from owner_id
     or challenge.enrollment_id is distinct from initial_id or challenge.issuer is distinct from issuer
     or challenge.evidence_sha256 is distinct from repeat('c',64)
     or challenge.expires_at_ms - challenge.issued_at_ms is distinct from 900000
     or (public.identity_issue_owner_recovery_challenge(admin_id,initial_id,issuer,repeat('c',64))).id is not null then
    raise exception 'challenge issuance did not enforce owner and generation binding';
  end if;

  create trigger identity_ci_block_lifecycle_audit before insert on public.identity_audit_log
    for each row execute function public.identity_ci_block_lifecycle_audit();
  begin
    perform public.identity_set_owner_recovery_enrollment(owner_id,initial_id,repeat('d',64),repeat('b',64));
    raise exception 'rotation succeeded without audit';
  exception when sqlstate 'P5002' then null;
  end;
  begin
    perform public.identity_revoke_owner_recovery_enrollment(owner_id,initial_id);
    raise exception 'revocation succeeded without audit';
  exception when sqlstate 'P5002' then null;
  end;
  begin
    perform public.identity_issue_owner_recovery_challenge(owner_id,initial_id,issuer,repeat('c',64));
    raise exception 'challenge issued without audit';
  exception when sqlstate 'P5002' then null;
  end;
  if (select count(*) from public.identity_owner_recovery_enrollments
      where owner_user_id = owner_id and id = initial_id and revoked_at is null) <> 1
     or (select count(*) from public.identity_owner_recovery_challenges where owner_user_id = owner_id) <> 1 then
    raise exception 'lifecycle changes survived failed audit';
  end if;
  drop trigger identity_ci_block_lifecycle_audit on public.identity_audit_log;

  rotated_id := public.identity_set_owner_recovery_enrollment(owner_id,initial_id,repeat('d',64),repeat('b',64));
  if rotated_id is null or rotated_id = initial_id
     or (public.identity_issue_owner_recovery_challenge(owner_id,initial_id,issuer,repeat('c',64))).id is not null
     or public.identity_record_owner_recovery_proof(challenge.id,owner_id,initial_id,repeat('e',64))
     or public.identity_revoke_owner_recovery_enrollment(owner_id,initial_id)
     or public.identity_set_owner_recovery_enrollment(owner_id,rotated_id,repeat('a',64),repeat('b',64)) is not null then
    raise exception 'rotation did not invalidate prior state';
  end if;

  update public.identity_global_roles set role = 'admin' where user_id = owner_id;
  if (public.identity_issue_owner_recovery_challenge(owner_id,rotated_id,issuer,repeat('c',64))).id is not null
     or not public.identity_revoke_owner_recovery_enrollment(owner_id,rotated_id)
     or public.identity_revoke_owner_recovery_enrollment(owner_id,rotated_id) then
    raise exception 'demotion issuance or revocation replay boundary failed';
  end if;
  update public.identity_global_roles set role = 'owner' where user_id = owner_id;
  if public.identity_set_owner_recovery_enrollment(owner_id,null,repeat('d',64),repeat('b',64)) is not null
     or (select count(*) from public.identity_audit_log where user_id = owner_id and
         action in ('owner_recovery_enrolled','owner_recovery_rotated','owner_recovery_revoked',
                    'owner_recovery_challenge_issued')) <> 4 then
    raise exception 'revoked key reuse accepted or audit counts incorrect';
  end if;
end
$test$;
rollback;
