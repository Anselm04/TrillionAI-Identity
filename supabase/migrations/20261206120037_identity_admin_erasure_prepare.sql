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
 exception when sqlstate 'P1051' then
  -- The subtransaction rolls back approval consumption and its audit event.
  return false;
 end;
 return true;
end;
$fn$;
revoke all on function public.identity_prepare_admin_erasure(uuid,uuid,uuid,uuid,text)
 from public,anon,authenticated,service_role,supabase_auth_admin;
commit;
