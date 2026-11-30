begin;

create table public.identity_mfa_recovery_resets (
  case_id uuid primary key references public.identity_mfa_recovery_cases(case_id) on delete cascade,
  executed_by uuid not null,
  execution_session uuid not null,
  executed_at timestamptz not null default now()
);
alter table public.identity_mfa_recovery_resets enable row level security;
revoke all on public.identity_mfa_recovery_resets from public, anon, authenticated, service_role;

-- Supabase Auth's factor removal and models.Logout are database operations.
-- Revoke the claimant's sessions before removing factors so no session survives
-- with stale assurance. Keep both operations and the audit in one transaction.
create function public.identity_execute_mfa_recovery_reset(p_actor uuid, p_session uuid, p_case uuid)
returns boolean
language plpgsql security definer set search_path = '' set lock_timeout = '3s'
as $reset$
declare
  claimant uuid;
begin
  select user_id into claimant from public.identity_mfa_recovery_cases
    where case_id = p_case for update;
  if not found or claimant = p_actor then return false; end if;

  -- Serialize role changes, including a promotion where no role row exists yet.
  lock table public.identity_global_roles in share mode;
  if not exists (
    select 1 from public.identity_global_roles where user_id = p_actor and role = 'owner'
  ) then return false; end if;

  perform 1 from auth.sessions
    where id = p_session and user_id = p_actor and (not_after is null or not_after > clock_timestamp())
    for update;
  if not found then return false; end if;

  if exists (
    select 1 from public.identity_mfa_recovery_resets
    where case_id = p_case and executed_by = p_actor and execution_session = p_session
  ) then return true; end if;

  -- Auth's factor and session foreign keys serialize new inserts for this account.
  perform 1 from auth.users where id = claimant for update;
  if not found then return false; end if;

  if public.identity_preview_mfa_recovery_reset(p_actor, p_session, p_case) is distinct from claimant
    or not exists (
      select 1 from public.identity_mfa_recovery_case_approvals
      where case_id = p_case and approved_by = p_actor and approval_session = p_session
        and expires_at > clock_timestamp()
    ) then return false; end if;

  -- Keep other factor types outside this TOTP-only recovery path.
  if exists (
    select 1 from auth.mfa_factors where user_id = claimant and factor_type <> 'totp'
  ) or not exists (
    select 1 from auth.mfa_factors where user_id = claimant and factor_type = 'totp' and status = 'verified'
  ) then return false; end if;

  delete from auth.sessions where user_id = claimant;
  delete from auth.mfa_factors where user_id = claimant and factor_type = 'totp';
  update public.identity_mfa_recovery_cases
    set status = 'closed', closed_at = now() where case_id = p_case;
  insert into public.identity_mfa_recovery_resets (case_id, executed_by, execution_session)
    values (p_case, p_actor, p_session);
  insert into public.identity_audit_log (user_id, action)
    values (p_actor, 'mfa_recovery_reset_executed');
  return true;
end
$reset$;

revoke all on function public.identity_execute_mfa_recovery_reset(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.identity_execute_mfa_recovery_reset(uuid, uuid, uuid) to service_role;

commit;
