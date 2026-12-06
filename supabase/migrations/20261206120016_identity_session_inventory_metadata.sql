begin;

-- Optional metadata from the provider's own row. No IP, user agent,
-- user identity details or OAuth client identifiers leave the database.
create function public.identity_list_session_metadata(p_user uuid,p_current uuid)
returns table(
  id uuid,created_at timestamptz,updated_at timestamptz,current_session boolean,
  last_refreshed_at timestamptz,session_kind text
)
language sql stable security definer set search_path=''
as $list$
  select s.id,s.created_at,s.updated_at,s.id=p_current,
    s.refreshed_at at time zone 'UTC',
    case when s.oauth_client_id is null then 'account'::text else 'connected_application'::text end
  from auth.sessions s
  where s.user_id=p_user and (s.not_after is null or s.not_after>now())
    and public.identity_session_active(p_user,p_current)
  order by s.created_at desc,s.id
$list$;

revoke all on function public.identity_list_session_metadata(uuid,uuid)
  from public,anon,authenticated,service_role,supabase_auth_admin;
grant execute on function public.identity_list_session_metadata(uuid,uuid) to service_role;

commit;
