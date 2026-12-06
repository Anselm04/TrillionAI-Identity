begin;
-- Retain the account fence after a final execution attempt is reserved. An
-- ambiguous outcome must never cause normal cancellation or replay.
alter table public.identity_admin_erasure_approvals
 add column execution_reserved_at timestamptz,
 add column finality_bundle_sha256 text,
 add column finality_valid_until timestamptz,
 add check (
  (execution_reserved_at is null and finality_bundle_sha256 is null and finality_valid_until is null)
  or (execution_reserved_at is not null and finality_bundle_sha256 is not null
   and finality_bundle_sha256 ~ '^[a-f0-9]{64}$' and finality_valid_until is not null
   and isfinite(execution_reserved_at) and isfinite(finality_valid_until)
   and execution_reserved_at < finality_valid_until and finality_valid_until <= expires_at)
 );

-- The independent caller must verify the signed bundle first. This fenced
-- database transition rechecks local readiness, consumes the one execution
-- slot, and records the exact receipt digest. It performs no provider call.
create function public.identity_reserve_admin_erasure_execution(
 p_operation uuid,p_subject uuid,p_requester uuid,p_plan text,
 p_finality_sha256 text,p_finality_until timestamptz
) returns boolean language plpgsql security invoker set search_path='' set lock_timeout='3s'
as $reserve$
declare
 v_now timestamptz;
begin
 if p_finality_sha256 is null or p_finality_sha256 !~ '^[a-f0-9]{64}$'
  or p_finality_until is null or not isfinite(p_finality_until) then
  return false;
 end if;
 -- This already takes role, membership, and subject locks in the same
 -- order as preparation and cancellation, keeping them until commit.
 if not public.identity_admin_erasure_local_ready(p_operation,p_subject,p_requester,p_plan) then
  return false;
 end if;
 v_now := clock_timestamp();
 update public.identity_admin_erasure_approvals
 set execution_reserved_at=v_now,finality_bundle_sha256=p_finality_sha256,finality_valid_until=p_finality_until
 where operation_id=p_operation and subject_id=p_subject and requester_id=p_requester
  and cleanup_plan_sha256=p_plan and consumed_at is not null and revoked_at is null
  and execution_reserved_at is null and p_finality_until>v_now and p_finality_until<=expires_at;
 if not found then return false; end if;
 insert into public.identity_audit_log(user_id,subject_user_id,action)
 values(p_requester,p_subject,'admin_erasure_execution_reserved');
 return true;
end;
$reserve$;
revoke all on function public.identity_reserve_admin_erasure_execution(uuid,uuid,uuid,text,text,timestamptz)
 from public,anon,authenticated,service_role,supabase_auth_admin;

-- Cancellation is still safe before a reservation; after it, the provider
-- outcome must be reconciled while the existing freeze remains in place.
create or replace function public.identity_abort_admin_erasure(
 p_operation uuid,p_subject uuid,p_requester uuid,p_plan text
) returns boolean language plpgsql security invoker set search_path='' set lock_timeout='3s'
as $abort$
begin
 lock table public.identity_global_roles in share mode;
 lock table public.identity_memberships in share mode;
 if not exists(select 1 from public.identity_global_roles where user_id=p_requester and role='owner')
 then return false; end if;
 perform 1 from auth.users where id=p_subject and deleted_at is null for update;
 if not found then return false; end if;
 perform 1 from public.identity_admin_erasure_freezes f
 join public.identity_admin_erasure_approvals a on a.operation_id=f.operation_id
 where f.subject_id=p_subject and f.operation_id=p_operation
 and a.subject_id=p_subject and a.requester_id=p_requester
 and a.cleanup_plan_sha256=p_plan and a.consumed_at is not null
 and a.execution_reserved_at is null
 for update of a;
 if not found then return false; end if;
 update public.identity_admin_erasure_approvals set revoked_at=coalesce(revoked_at,clock_timestamp())
 where operation_id=p_operation;
 delete from public.identity_admin_erasure_freezes
 where subject_id=p_subject and operation_id=p_operation;
 if not found then raise exception 'erasure freeze changed'; end if;
 insert into public.identity_audit_log(user_id,subject_user_id,action)
 values(p_requester,p_subject,'admin_erasure_preparation_aborted');
 return true;
end;
$abort$;
revoke all on function public.identity_abort_admin_erasure(uuid,uuid,uuid,text)
 from public,anon,authenticated,service_role,supabase_auth_admin;
commit;
