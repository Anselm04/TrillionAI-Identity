begin;

alter table public.identity_audit_log add column subject_user_id uuid;

-- Supabase Auth owns sessions and their dependent refresh tokens.
create function public.identity_owner_revoke_customer_sessions(
  p_actor uuid, p_session uuid, p_subject uuid
)
returns boolean
language plpgsql security definer set search_path = '' set lock_timeout = '3s'
as $revoke$
begin
  if p_actor is null or p_session is null or p_subject is null or p_actor = p_subject then
    return false;
  end if;

  -- Protect against concurrent role changes, including a new role assignment.
  lock table public.identity_global_roles in share mode;
  if not exists (
    select 1 from public.identity_global_roles where user_id = p_actor and role = 'owner'
  ) or exists (
    select 1 from public.identity_global_roles where user_id = p_subject
  ) then return false; end if;

  perform 1 from auth.sessions
    where id = p_session and user_id = p_actor
      and (not_after is null or not_after > clock_timestamp())
    for update;
  if not found then return false; end if;

  perform 1 from auth.users where id = p_subject for update;
  if not found then return false; end if;

  delete from auth.sessions where user_id = p_subject;
  if found then
    insert into public.identity_audit_log (user_id, action, subject_user_id)
      values (p_actor, 'customer_sessions_revoked', p_subject);
  end if;
  return true;
end
$revoke$;

revoke all on function public.identity_owner_revoke_customer_sessions(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.identity_owner_revoke_customer_sessions(uuid, uuid, uuid)
  to service_role;

commit;
