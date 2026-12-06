begin;
-- Consume approval and establish the existing allocation freeze atomically.
-- No runtime grant and no destructive execution.
create function public.identity_prepare_admin_erasure(
 p_approval uuid,p_operation uuid,p_subject uuid,p_requester uuid,p_plan text
) returns boolean language plpgsql security invoker set search_path='' set lock_timeout='3s'
as $fn$
begin
 -- Match the lock order of the existing freeze operation.
 lock table public.identity_global_roles in share mode;
 lock table public.identity_memberships in share mode;
 begin
  if not public.identity_consume_admin_erasure_approval(
   p_approval,p_operation,p_subject,p_requester,p_plan) then
   return false;
  end if;
  if not public.identity_start_admin_erasure_freeze(p_operation,p_subject) then
   raise exception using errcode='P1051',message='erasure preparation refused';
  end if;
  -- The subject row remains locked by the existing freeze until commit.
  -- Revoke provider sessions using the canonical Auth session table.
  delete from auth.sessions where user_id=p_subject;
  insert into public.identity_audit_log(user_id,subject_user_id,action)
  values(p_requester,p_subject,'admin_erasure_sessions_revoked');
 exception when sqlstate 'P1051' then
  -- The subtransaction rolls back approval consumption and its audit event.
  return false;
 end;
 return true;
end;
$fn$;
revoke all on function public.identity_prepare_admin_erasure(uuid,uuid,uuid,uuid,text)
 from public,anon,authenticated,service_role,supabase_auth_admin;
-- Reuse the provider session-creation gate pattern already used for
-- customer suspension. Existing sessions are revoked in the preparation
-- transaction; new sessions cannot be inserted while the freeze exists.
create function public.identity_admin_erasure_session_gate()
returns trigger language plpgsql security definer set search_path='' set lock_timeout='3s'
as $gate$
begin
 perform 1 from auth.users where id=new.user_id for key share;
 if not found or exists(select 1 from public.identity_admin_erasure_freezes where subject_id=new.user_id)
 then raise exception using errcode='42501',message='Account authentication is unavailable'; end if;
 return new;
end;
$gate$;
revoke all on function public.identity_admin_erasure_session_gate()
 from public,anon,authenticated,service_role,supabase_auth_admin;
create trigger identity_admin_erasure_session_gate before insert on auth.sessions
for each row execute function public.identity_admin_erasure_session_gate();
-- Local readiness is not external cleanup proof or permission to delete.
-- Keep the freeze in place; a missing local mapping alone cannot prove
-- external billing or product finality.
create function public.identity_admin_erasure_local_ready(
 p_operation uuid,p_subject uuid,p_requester uuid,p_plan text
) returns boolean language plpgsql security invoker set search_path='' set lock_timeout='3s'
as $ready$
begin
 lock table public.identity_global_roles in share mode;
 lock table public.identity_memberships in share mode;
 perform 1 from auth.users where id=p_subject and deleted_at is null for update;
 if not found then return false; end if;
 if not exists(
  select 1 from public.identity_admin_erasure_freezes f
  join public.identity_admin_erasure_approvals a on a.operation_id=f.operation_id
  where f.subject_id=p_subject and f.operation_id=p_operation
   and a.subject_id=p_subject and a.requester_id=p_requester
   and a.cleanup_plan_sha256=p_plan and a.consumed_at is not null
   and a.revoked_at is null and a.expires_at>clock_timestamp()
 ) then return false; end if;
 if not exists(select 1 from public.identity_global_roles where user_id=p_requester and role='owner')
 or exists(select 1 from public.identity_global_roles where user_id=p_subject)
 or exists(select 1 from public.identity_memberships where user_id=p_subject and role in ('owner','admin') and status='active')
 or exists(select 1 from public.identity_product_erasure_dependencies where user_id=p_subject)
 or exists(select 1 from public.identity_stripe_customers where user_id=p_subject)
 or exists(select 1 from auth.sessions where user_id=p_subject)
 then return false; end if;
 return true;
end;
$ready$;
revoke all on function public.identity_admin_erasure_local_ready(uuid,uuid,uuid,text)
 from public,anon,authenticated,service_role,supabase_auth_admin;
-- Abandon a prepared operation without deleting the account or its assets.
-- An expired approval may be abandoned, never reused. Only the independent
-- operator can call this function; requester must still be the owner.
create function public.identity_abort_admin_erasure(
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
