begin;
-- No runtime grants. This ledger authorizes preparation only, not deletion.
create table public.identity_admin_erasure_approvals (
 approval_id uuid primary key,
 operation_id uuid not null unique,
 subject_id uuid not null,
 requester_id uuid not null,
 cleanup_plan_sha256 text not null check(cleanup_plan_sha256 ~ '^[a-f0-9]{64}$'),
 signed_packet_sha256 text not null unique check(signed_packet_sha256 ~ '^[a-f0-9]{64}$'),
 expires_at timestamptz not null check(isfinite(expires_at)),
 consumed_at timestamptz,
 revoked_at timestamptz,
 check(subject_id<>requester_id)
);
alter table public.identity_admin_erasure_approvals enable row level security;
revoke all on public.identity_admin_erasure_approvals from public,anon,authenticated,service_role,supabase_auth_admin;
create function public.identity_consume_admin_erasure_approval(
 p_approval uuid,p_operation uuid,p_subject uuid,p_requester uuid,p_plan text
) returns boolean language plpgsql security invoker set search_path='' set lock_timeout='2s'
as $fn$
begin
 if p_subject is null or p_requester is null or p_subject=p_requester then return false; end if;
 lock table public.identity_global_roles in share mode;
 if not exists(select 1 from public.identity_global_roles where user_id=p_requester and role='owner')
 or exists(select 1 from public.identity_global_roles where user_id=p_subject) then return false; end if;
 perform 1 from auth.users where id=p_subject and deleted_at is null for update;
 if not found then return false; end if;
 update public.identity_admin_erasure_approvals
 set consumed_at=clock_timestamp()
 where approval_id=p_approval and operation_id=p_operation and subject_id=p_subject
 and requester_id=p_requester and cleanup_plan_sha256=p_plan
 and consumed_at is null and revoked_at is null and expires_at>clock_timestamp()
 and expires_at<=clock_timestamp()+interval '15 minutes';
 if not found then return false; end if;
 insert into public.identity_audit_log(user_id,subject_user_id,action)
 values(p_requester,p_subject,'admin_erasure_preparation_authorized');
 return true;
end;
$fn$;
revoke all on function public.identity_consume_admin_erasure_approval(uuid,uuid,uuid,uuid,text)
 from public,anon,authenticated,service_role,supabase_auth_admin;
commit;
