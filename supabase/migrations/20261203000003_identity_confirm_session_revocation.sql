-- Read-only confirmation when Auth already revoked sessions during a password update.
-- Only the existing Identity service role may check the authenticated principal.
begin;
create function public.identity_confirm_no_sessions(p_user uuid)
returns boolean language sql stable security definer set search_path=''
as $confirm$
  select p_user is not null
    and exists (select 1 from auth.users u where u.id = p_user)
    and not exists (select 1 from auth.sessions s where s.user_id = p_user)
$confirm$;

revoke all on function public.identity_confirm_no_sessions(uuid)
  from public, anon, authenticated;
grant execute on function public.identity_confirm_no_sessions(uuid) to service_role;
commit;
