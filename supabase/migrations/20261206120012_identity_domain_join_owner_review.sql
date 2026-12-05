begin;

alter table public.identity_organisation_join_requests
  add column request_id uuid not null default pg_catalog.gen_random_uuid() unique;
create index identity_organisation_join_review_order
  on public.identity_organisation_join_requests (organisation_id,request_id);

-- A fresh verified authenticator is checked at the authenticated API entry.
-- The DB rechecks active first-party AAL2 and the actual tenant owner row.
create function public.identity_review_domain_join_requests(
  p_actor uuid,p_session uuid,p_organisation uuid,p_after uuid,p_limit integer
)
returns jsonb language plpgsql security definer set search_path='' set lock_timeout='3s'
as $review$
begin
  if p_limit is null or p_limit not between 1 and 25 then return null; end if;
  perform 1 from public.identity_memberships m
    where m.organisation_id=p_organisation and m.user_id=p_actor
      and m.role='owner' and m.status='active' for share;
  if not found then return null; end if;
  perform 1 from auth.sessions s where s.id=p_session and s.user_id=p_actor
    and s.oauth_client_id is null and s.aal::text='aal2'
    and (s.not_after is null or s.not_after>pg_catalog.clock_timestamp())
    for share;
  if not found or not public.identity_session_active(p_actor,p_session) then return null; end if;

  -- Audit before disclosing contact details; never store those details in the audit.
  insert into public.identity_audit_log(user_id,action) values(p_actor,'organisation_domain_join_queue_viewed');
  return (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(result) order by result.request_id),'[]'::jsonb)
    from (
      select r.request_id,u.email,r.requested_at
      from public.identity_organisation_join_requests r
      join public.identity_organisation_join_domains d on d.id=r.domain_id and d.organisation_id=r.organisation_id
      join auth.users u on u.id=r.user_id
      where r.organisation_id=p_organisation and (p_after is null or r.request_id>p_after)
        and d.verified_at<=now() and d.expires_at>now()
        and u.email_confirmed_at is not null and u.is_anonymous=false
        and (u.banned_until is null or u.banned_until<=now())
        and u.email collate "C" ~ '^[^@[:space:]]+@[^@[:space:]]+$'
        and d.domain=pg_catalog.split_part(pg_catalog.lower(u.email collate "C"),'@',2)
        and not exists (select from public.identity_memberships m
          where m.organisation_id=r.organisation_id and m.user_id=r.user_id)
      order by r.request_id limit p_limit
    ) result);
end;
$review$;

revoke all on function public.identity_review_domain_join_requests(uuid,uuid,uuid,uuid,integer)
  from public, anon, authenticated, service_role, supabase_auth_admin;
grant execute on function public.identity_review_domain_join_requests(uuid,uuid,uuid,uuid,integer) to service_role;

commit;
