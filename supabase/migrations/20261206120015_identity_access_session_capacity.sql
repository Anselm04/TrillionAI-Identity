begin;

-- Restrict only this Identity API and only by explicit operator policy.
-- This is not a token revocation, and does not alter provider sessions.
alter table public.identity_access_session_window
  add column max_sessions integer check (max_sessions between 1 and 50),
  drop constraint identity_access_session_window_check,
  add constraint identity_access_session_window_has_policy
    check (absolute_seconds is not null or idle_seconds is not null or max_sessions is not null);

create or replace function public.identity_check_access_session_window(p_user uuid,p_session uuid)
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
  if policy.max_sessions is not null then
    perform 1 from (
      select s.id from auth.sessions s
      where s.user_id=p_user and s.oauth_client_id is null
        and s.created_at is not null and s.created_at<=at_time
        and (s.not_after is null or s.not_after>at_time)
        and (s.refreshed_at is null or s.refreshed_at at time zone 'UTC' <= at_time)
        and (policy.absolute_seconds is null or s.created_at+pg_catalog.make_interval(secs=>policy.absolute_seconds)>at_time)
        and (policy.idle_seconds is null or greatest(s.created_at,s.refreshed_at at time zone 'UTC')+
          pg_catalog.make_interval(secs=>policy.idle_seconds)>at_time)
      order by s.created_at desc,s.id desc
      limit policy.max_sessions
    ) newest where newest.id=p_session;
    if not found then return 'restricted'; end if;
  end if;
  return 'active';
end;
$access_window$;

commit;
