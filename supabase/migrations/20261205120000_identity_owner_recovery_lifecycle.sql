begin;

-- Operator-only lifecycle. All public-key attestations and custody decisions
-- occur under independent governance before calling these functions.
create function public.identity_set_owner_recovery_enrollment(
  p_owner uuid, p_expected uuid, p_claimant_key text, p_approver_key text
)
returns uuid
language plpgsql security invoker set search_path = '' set lock_timeout = '3s'
as $enroll$
declare
  current_enrollment public.identity_owner_recovery_enrollments%rowtype;
  enrollment_id uuid;
begin
  if p_owner is null or p_claimant_key is null or p_approver_key is null
     or p_claimant_key !~ '^[0-9a-f]{64}$' or p_approver_key !~ '^[0-9a-f]{64}$'
     or p_claimant_key = p_approver_key then return null; end if;

  perform 1 from public.identity_global_roles
    where user_id = p_owner and role = 'owner' for share;
  if not found then return null; end if;

  -- Serialize rotations and revocations, including first enrollment with no row.
  lock table public.identity_owner_recovery_enrollments in share row exclusive mode;
  select * into current_enrollment from public.identity_owner_recovery_enrollments
    where owner_user_id = p_owner and revoked_at is null for update;
  if current_enrollment.id is distinct from p_expected then return null; end if;
  if (p_claimant_key, p_approver_key) =
     (current_enrollment.claimant_key, current_enrollment.approver_key) then return null; end if;

  -- Rotation may retain the current key in its own role. A replaced key
  -- cannot be restored or moved across the custody boundary.
  if exists (
    select 1 from public.identity_owner_recovery_enrollments e
    where (
      p_claimant_key is distinct from current_enrollment.claimant_key
      and p_claimant_key in (e.claimant_key, e.approver_key)
    ) or (
      p_approver_key is distinct from current_enrollment.approver_key
      and p_approver_key in (e.claimant_key, e.approver_key)
    )
  ) then return null; end if;

  update public.identity_owner_recovery_enrollments set revoked_at = clock_timestamp()
    where id = current_enrollment.id;
  insert into public.identity_owner_recovery_enrollments(id, owner_user_id, claimant_key, approver_key)
    values (gen_random_uuid(), p_owner, p_claimant_key, p_approver_key) returning id into enrollment_id;
  insert into public.identity_audit_log(user_id, action) values (
    p_owner, case when p_expected is null then 'owner_recovery_enrolled' else 'owner_recovery_rotated' end
  );
  return enrollment_id;
end
$enroll$;

create function public.identity_revoke_owner_recovery_enrollment(p_owner uuid, p_expected uuid)
returns boolean
language plpgsql security invoker set search_path = '' set lock_timeout = '3s'
as $revoke$
begin
  lock table public.identity_owner_recovery_enrollments in share row exclusive mode;
  -- Permit cleanup after a role change, but only for the exact generation.
  update public.identity_owner_recovery_enrollments set revoked_at = clock_timestamp()
    where id = p_expected and owner_user_id = p_owner and revoked_at is null;
  if not found then return false; end if;
  insert into public.identity_audit_log(user_id, action) values (p_owner, 'owner_recovery_revoked');
  return true;
end
$revoke$;

create function public.identity_issue_owner_recovery_challenge(
  p_owner uuid, p_enrollment uuid, p_issuer text, p_evidence_sha256 text
)
returns public.identity_owner_recovery_challenges
language plpgsql security invoker set search_path = '' set lock_timeout = '3s'
as $issue$
declare
  challenge public.identity_owner_recovery_challenges;
  issued_ms bigint;
begin
  perform 1 from public.identity_owner_recovery_enrollments e
    join public.identity_global_roles g on g.user_id = e.owner_user_id
    where e.id = p_enrollment and e.owner_user_id = p_owner
      and e.revoked_at is null and g.role = 'owner' for share of e, g;
  if not found then return null; end if;

  issued_ms := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  insert into public.identity_owner_recovery_challenges
    (id, owner_user_id, enrollment_id, issuer, issued_at_ms, expires_at_ms, evidence_sha256)
    values (gen_random_uuid(), p_owner, p_enrollment, p_issuer, issued_ms, issued_ms + 900000, p_evidence_sha256)
    returning * into challenge;
  insert into public.identity_audit_log(user_id, action) values (p_owner, 'owner_recovery_challenge_issued');
  return challenge;
end
$issue$;

revoke all on function public.identity_set_owner_recovery_enrollment(uuid,uuid,text,text),
  public.identity_revoke_owner_recovery_enrollment(uuid,uuid),
  public.identity_issue_owner_recovery_challenge(uuid,uuid,text,text)
  from public, anon, authenticated, service_role, supabase_auth_admin;

commit;
