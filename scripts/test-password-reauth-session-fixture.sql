-- Install only in the disposable session fixture, never in a product DB.
create function public.fixture_identity_set_password_session_age(
  p_user uuid, p_session uuid, p_requires_reauthentication boolean
) returns boolean language plpgsql security definer set search_path = '' as $fixture$
begin
  update auth.sessions s
  set created_at = case when p_requires_reauthentication
      then now() - interval '25 hours' else now() end
  where s.user_id = p_user and s.id = p_session and exists (
    select 1 from auth.users u where u.id = p_user
      and u.email ~ '^api-password-[a-f0-9-]+@identity[.]invalid$'
  );
  return found;
end;
$fixture$;
revoke all on function public.fixture_identity_set_password_session_age(uuid,uuid,boolean)
  from public, anon, authenticated;
grant execute on function public.fixture_identity_set_password_session_age(uuid,uuid,boolean)
  to service_role;
