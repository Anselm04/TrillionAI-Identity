begin;
-- Operator-only atomic hard deletion. The existing restrictive freeze remains
-- in force until the transaction holds the subject and authorization locks.
-- Any FK, trigger, audit or deletion failure rolls the entire operation back.
create table public.identity_admin_erasure_completions (
 operation_id uuid primary key references public.identity_admin_erasure_approvals(operation_id),
 subject_id uuid not null unique,
 finality_sha256 text not null unique check(finality_sha256 ~ '^[a-f0-9]{64}$'),
 completed_at timestamptz not null default clock_timestamp()
);
alter table public.identity_admin_erasure_completions enable row level security;
revoke all on public.identity_admin_erasure_completions from public,anon,authenticated,service_role,supabase_auth_admin;

create function public.identity_finalize_admin_erasure(
 p_approval uuid,p_operation uuid,p_subject uuid,p_requester uuid,p_plan text,
 p_packet text,p_finality text,p_expiry timestamptz
) returns boolean language plpgsql security invoker set search_path='' set lock_timeout='3s'
as $fn$
begin
 if p_subject is null or p_requester is null or p_subject=p_requester
 or p_finality is null or p_finality !~ '^[a-f0-9]{64}$'
 or p_packet is null or p_packet !~ '^[a-f0-9]{64}$'
 or p_expiry is null or not isfinite(p_expiry) or p_expiry<=clock_timestamp()
 then return false; end if;
 if not public.identity_admin_erasure_local_ready(p_operation,p_subject,p_requester,p_plan)
 then return false; end if;
 -- local_ready retains table and subject locks to transaction end.
 perform 1 from public.identity_admin_erasure_approvals a
 where a.approval_id=p_approval and a.operation_id=p_operation
 and a.subject_id=p_subject and a.requester_id=p_requester
 and a.cleanup_plan_sha256=p_plan and a.signed_packet_sha256=p_packet
 and a.consumed_at is not null and a.revoked_at is null
 and a.expires_at>=p_expiry and a.expires_at>clock_timestamp()
 for update;
 if not found or p_expiry<=clock_timestamp() then return false; end if;
 insert into public.identity_admin_erasure_completions(operation_id,subject_id,finality_sha256)
 values(p_operation,p_subject,p_finality);
 delete from public.identity_admin_erasure_freezes where subject_id=p_subject and operation_id=p_operation;
 if not found then raise exception 'erasure freeze changed'; end if;
 -- Provider hard-delete semantics: remove the canonical user row and let
 -- provider/database FK constraints enforce dependent deletion. This direct
 -- operator SQL path requires qualification against the pinned Auth schema.
 delete from auth.users where id=p_subject and deleted_at is null;
 if not found then raise exception 'canonical user deletion not confirmed'; end if;
 insert into public.identity_audit_log(user_id,subject_user_id,action)
 values(p_requester,p_subject,'admin_erasure_completed');
 return true;
end;
$fn$;
revoke all on function public.identity_finalize_admin_erasure(uuid,uuid,uuid,uuid,text,text,text,timestamptz)
 from public,anon,authenticated,service_role,supabase_auth_admin;

create function public.identity_confirm_admin_erasure(p_operation uuid,p_subject uuid)
returns boolean language sql security invoker set search_path=''
as $fn$
 select exists(select 1 from public.identity_admin_erasure_completions
 where operation_id=p_operation and subject_id=p_subject)
 and not exists(select 1 from auth.users where id=p_subject)
 and not exists(select 1 from auth.sessions where user_id=p_subject);
$fn$;
revoke all on function public.identity_confirm_admin_erasure(uuid,uuid)
 from public,anon,authenticated,service_role,supabase_auth_admin;
commit;
