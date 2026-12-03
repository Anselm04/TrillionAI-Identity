begin;
delete from public.identity_global_roles where role = 'owner';

insert into auth.users(id) values
 ('bb001000-0000-4000-8000-000000000001'),
 ('bb001000-0000-4000-8000-000000000002');
insert into public.identity_global_roles(user_id,role) values
 ('bb001000-0000-4000-8000-000000000001','owner');
insert into auth.sessions(id,user_id) values
 ('bb002000-0000-4000-8000-000000000001','bb001000-0000-4000-8000-000000000001');
insert into auth.mfa_factors(id,user_id,factor_type,status) values
 ('bb003000-0000-4000-8000-000000000001','bb001000-0000-4000-8000-000000000001','totp','verified');

create function public.identity_ci_block_owner_proof_audit() returns trigger
language plpgsql as $trigger$
begin
  if new.action = 'owner_recovery_proof_recorded' then
    raise exception using errcode = 'P5001', message = 'simulated audit failure';
  end if;
  return new;
end
$trigger$;
create trigger identity_ci_block_owner_proof_audit before insert on public.identity_audit_log
for each row execute function public.identity_ci_block_owner_proof_audit();

do $test$
declare
  owner_id constant uuid := 'bb001000-0000-4000-8000-000000000001';
  other_id constant uuid := 'bb001000-0000-4000-8000-000000000002';
  enrollment constant uuid := 'bb004000-0000-4000-8000-000000000001';
  current_challenge constant uuid := 'bb005000-0000-4000-8000-000000000001';
  expired_challenge constant uuid := 'bb005000-0000-4000-8000-000000000002';
  rotation_challenge constant uuid := 'bb005000-0000-4000-8000-000000000003';
  digest constant text := repeat('c',64);
  principal text;
begin
  foreach principal in array array['anon','authenticated','service_role'] loop
    if has_table_privilege(principal,'public.identity_owner_recovery_enrollments','select,insert,update,delete')
       or has_table_privilege(principal,'public.identity_owner_recovery_challenges','select,insert,update,delete')
       or has_table_privilege(principal,'public.identity_owner_recovery_proof_receipts','select,insert,update,delete')
       or has_function_privilege(principal,
          'public.identity_record_owner_recovery_proof(uuid,uuid,uuid,text)','execute') then
      raise exception 'runtime principal % has recovery ceremony privileges', principal;
    end if;
  end loop;

  begin
    insert into public.identity_owner_recovery_enrollments(id,owner_user_id,claimant_key,approver_key)
      values(enrollment,owner_id,repeat('a',64),repeat('a',64));
    raise exception 'duplicate enrollment key accepted';
  exception when check_violation then null;
  end;
  insert into public.identity_owner_recovery_enrollments(id,owner_user_id,claimant_key,approver_key)
    values(enrollment,owner_id,repeat('a',64),repeat('b',64));

  insert into public.identity_owner_recovery_challenges
    (id,owner_user_id,enrollment_id,issuer,issued_at_ms,expires_at_ms,evidence_sha256)
  select id, owner_id, enrollment, 'https://identity.example/auth/v1',
    ts + shift - 1000, ts + shift + 10000, digest
  from (values (current_challenge, 0),(expired_challenge, -20000),(rotation_challenge, 0)) v(id,shift)
  cross join (select floor(extract(epoch from clock_timestamp())*1000)::bigint as ts) t;

  if public.identity_record_owner_recovery_proof(current_challenge,other_id,enrollment,digest)
     or public.identity_record_owner_recovery_proof(current_challenge,owner_id,other_id,digest)
     or public.identity_record_owner_recovery_proof(expired_challenge,owner_id,enrollment,digest)
     or public.identity_record_owner_recovery_proof(current_challenge,owner_id,enrollment,'bad digest') then
    raise exception 'invalid proof context accepted';
  end if;

  begin
    perform public.identity_record_owner_recovery_proof(current_challenge,owner_id,enrollment,digest);
    raise exception 'audit failure was not propagated';
  exception when sqlstate 'P5001' then null;
  end;
  if exists (select 1 from public.identity_owner_recovery_proof_receipts where challenge_id=current_challenge) then
    raise exception 'audit failure did not roll back the receipt';
  end if;
  drop trigger identity_ci_block_owner_proof_audit on public.identity_audit_log;

  if not public.identity_record_owner_recovery_proof(current_challenge,owner_id,enrollment,digest)
     or public.identity_record_owner_recovery_proof(current_challenge,owner_id,enrollment,digest) then
    raise exception 'one-time proof claim failed';
  end if;
  if (select count(*) from public.identity_owner_recovery_proof_receipts r
      join public.identity_audit_log a on a.id=r.audit_event_id
      where r.challenge_id=current_challenge and r.transcript_sha256=digest
        and a.user_id=owner_id and a.action='owner_recovery_proof_recorded') <> 1 then
    raise exception 'expected exactly one audit-linked receipt';
  end if;

  update public.identity_global_roles set role='admin' where user_id=owner_id;
  if public.identity_record_owner_recovery_proof(rotation_challenge,owner_id,enrollment,digest) then
    raise exception 'a non-owner recorded a proof';
  end if;
  update public.identity_global_roles set role='owner' where user_id=owner_id;
  update public.identity_owner_recovery_enrollments set revoked_at=clock_timestamp() where id=enrollment;
  if public.identity_record_owner_recovery_proof(rotation_challenge,owner_id,enrollment,digest) then
    raise exception 'a revoked enrollment recorded a proof';
  end if;
  if not exists (select 1 from auth.sessions where user_id=owner_id)
     or not exists (select 1 from auth.mfa_factors where user_id=owner_id and status='verified') then
    raise exception 'proof recording modified the authentication state';
  end if;
end
$test$;

rollback;
