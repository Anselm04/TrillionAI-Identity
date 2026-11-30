-- A decision is tied to a single case version and two current reviewers.
-- This migration deliberately grants no provider mutation privileges.
create table public.identity_mfa_recovery_case_approvals (
  case_id uuid not null references public.identity_mfa_recovery_cases(case_id) on delete cascade,
  approved_by uuid not null,
  approval_session uuid not null,
  corroborated_by uuid not null,
  approved_at timestamptz not null,
  expires_at timestamptz not null,
  primary key (case_id, approved_at),
  check (approved_by <> corroborated_by),
  check (expires_at > approved_at)
);
alter table public.identity_mfa_recovery_case_approvals enable row level security;
revoke all on public.identity_mfa_recovery_case_approvals from public, anon, authenticated, service_role;
grant select on public.identity_mfa_recovery_case_approvals to service_role;

create function public.identity_approve_mfa_recovery(p_actor uuid, p_session uuid, p_case uuid)
returns boolean language plpgsql security definer set search_path = '' as $fn$
declare
  claimant uuid;
  recorded_role text;
  supporting_reviewer uuid;
begin
  if p_actor is null or p_session is null or p_case is null then return false; end if;
  select user_id, requested_role into claimant, recorded_role
    from public.identity_mfa_recovery_cases
   where case_id = p_case and status = 'pending' for update;
  if not found or claimant = p_actor or recorded_role = 'owner' then return false; end if;
  if not exists (select 1 from public.identity_global_roles where user_id = p_actor and role = 'owner')
     or exists (select 1 from public.identity_global_roles where user_id = claimant and role = 'owner')
     or public.identity_session_active(p_actor, p_session) is distinct from true then
    return false;
  end if;
  if exists (select 1 from public.identity_mfa_recovery_case_reviews
             where case_id = p_case and review_outcome = 'insufficient_evidence') then
    return false;
  end if;
  if not exists (select 1 from public.identity_mfa_recovery_case_reviews
                 where case_id = p_case and reviewer_id = p_actor
                   and review_outcome = 'identity_evidence_sighted'
                   and reviewed_at >= now() - interval '24 hours') then
    return false;
  end if;
  select r.reviewer_id into supporting_reviewer
    from public.identity_mfa_recovery_case_reviews r
    join public.identity_global_roles g on g.user_id = r.reviewer_id
   where r.case_id = p_case and r.reviewer_id not in (p_actor, claimant)
     and g.role in ('owner', 'admin')
     and r.review_outcome = 'identity_evidence_sighted'
     and r.reviewed_at >= now() - interval '24 hours'
   order by r.reviewed_at, r.reviewer_id limit 1;
  if supporting_reviewer is null then return false; end if;
  if exists(select 1 from public.identity_mfa_recovery_case_approvals
             where case_id=p_case and expires_at>now()) then return false; end if;
  insert into public.identity_mfa_recovery_case_approvals
    (case_id, approved_by, approval_session, corroborated_by, approved_at, expires_at)
    values (p_case, p_actor, p_session, supporting_reviewer, now(), now() + interval '30 minutes');
  insert into public.identity_audit_log(user_id, action) values (p_actor, 'mfa_recovery_approved');
  return true;
end;
$fn$;
revoke all on function public.identity_approve_mfa_recovery(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.identity_approve_mfa_recovery(uuid, uuid, uuid) to service_role;
