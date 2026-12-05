begin;

-- Optional Identity API policy owned by the database operator. The
-- application runtime cannot create, read or change policy rows directly.
create table public.identity_access_session_window (
  singleton boolean primary key default true check (singleton),
  absolute_seconds integer check (absolute_seconds between 10 and 31536000),
  idle_seconds integer check (idle_seconds between 10 and 31536000),
  check (absolute_seconds is not null or idle_seconds is not null)
);
alter table public.identity_access_session_window enable row level security;
revoke all on public.identity_access_session_window
  from public, anon, authenticated, service_role, supabase_auth_admin;

create function public.identity_check_access_session_window(p_user uuid,p_session uuid)
returns text language plpgsql stable security definer set search_path=''
as $access_window$
declare
  policy public.identity_access_session_window%rowtype;
  original_created timestamptz;
  original_refreshed timestamptz;
  at_time timestamptz := statement_timestamp();
begin
  select w.* into policy from public.identity_access_session_window w where w.singleton;
  if not found then return 'unavailable'; end if;
  if not public.identity_session_active(p_user,p_session) then return 'revoked'; end if;
  select s.created_at,s.refreshed_at at time zone 'UTC' into original_created,original_refreshed
    from auth.sessions s where s.id=p_session and s.user_id=p_user;
  if not found then return 'revoked'; end if;
  if original_created is null or original_created>at_time
    or (original_refreshed is not null and original_refreshed>at_time) then
    return 'unavailable';
  end if;
  if (policy.absolute_seconds is not null and original_created+pg_catalog.make_interval(secs=>policy.absolute_seconds)<=at_time)
    or (policy.idle_seconds is not null and greatest(original_created,original_refreshed)+pg_catalog.make_interval(secs=>policy.idle_seconds)<=at_time) then
    return 'expired';
  end if;
  return 'active';
end;
$access_window$;

revoke all on function public.identity_check_access_session_window(uuid,uuid)
  from public, anon, authenticated, service_role, supabase_auth_admin;
grant execute on function public.identity_check_access_session_window(uuid,uuid) to service_role;

commit;
