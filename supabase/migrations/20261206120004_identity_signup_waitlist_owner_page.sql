begin;

alter table public.identity_signup_waitlist
  add column request_id uuid not null default gen_random_uuid() unique;
create index identity_signup_waitlist_requested_order
  on public.identity_signup_waitlist (requested_at, request_id);

-- The API must prove a fresh owner TOTP before calling this service-only
-- function. The database rechecks live first-party owner authorization.
create function public.identity_owner_signup_waitlist_page(
  p_actor uuid, p_session uuid, p_after_time timestamptz,
  p_after_id uuid, p_limit integer
)
returns table (request_id uuid, email text, requested_at timestamptz, expires_at timestamptz)
language plpgsql security definer set search_path = '' set lock_timeout = '3s'
as $page$
begin
  if p_actor is null or p_session is null or p_limit is null or p_limit not between 1 and 25
      or ((p_after_time is null) <> (p_after_id is null)) then
    return;
  end if;

  lock table public.identity_global_roles in share mode;
  if not exists(select 1 from public.identity_global_roles g where g.user_id=p_actor and g.role='owner')
    then return; end if;
  perform 1 from auth.sessions s
    where s.id=p_session and s.user_id=p_actor and s.oauth_client_id is null
      and s.aal::text='aal2' and (s.not_after is null or s.not_after > clock_timestamp())
    for update;
  if not found or not public.identity_session_active(p_actor,p_session)
    or not exists(select 1 from public.identity_signup_waitlist_policy p where p.singleton and p.enabled)
    or not exists(select 1 from public.identity_signup_admission_policy p where p.singleton and p.required)
    then return; end if;

  -- No contact data in the audit event. Audit failure withholds the page.
  insert into public.identity_audit_log(user_id,action) values (p_actor,'signup_waitlist_page_viewed');
  return query select w.request_id,w.email,w.requested_at,w.expires_at
    from public.identity_signup_waitlist w
    where w.expires_at>statement_timestamp()
      and (p_after_time is null or (w.requested_at,w.request_id)>(p_after_time,p_after_id))
    order by w.requested_at,w.request_id
    limit p_limit;
end
$page$;

revoke all on function public.identity_owner_signup_waitlist_page(uuid,uuid,timestamptz,uuid,integer)
  from public, anon, authenticated, service_role, supabase_auth_admin;
grant execute on function public.identity_owner_signup_waitlist_page(uuid,uuid,timestamptz,uuid,integer)
  to service_role;

commit;
