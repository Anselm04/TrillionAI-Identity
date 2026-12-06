begin;

-- A decision to renew this domain must not bring a previously expired
-- request back. Existing requests get no longer than the current evidence.
alter table public.identity_organisation_join_requests
  add column expires_at timestamptz,
  add column approval_verified_at timestamptz,
  add column approval_evidence_digest text;
update public.identity_organisation_join_requests r
  set expires_at=least(d.expires_at, r.requested_at + interval '2160 hours'),
      approval_verified_at=least(d.verified_at, r.requested_at),
      approval_evidence_digest=d.verification_sha256
  from public.identity_organisation_join_domains d
  where d.id=r.domain_id and d.organisation_id=r.organisation_id;
alter table public.identity_organisation_join_requests
  alter column expires_at set not null,
  alter column approval_verified_at set not null,
  alter column approval_evidence_digest set not null;
create index identity_organisation_join_request_expiry
  on public.identity_organisation_join_requests (expires_at,request_id);

create or replace function public.identity_request_domain_join(p_actor uuid, p_session uuid, p_email text)
returns void language plpgsql security definer set search_path='' set lock_timeout='3s'
as $join_request$
declare
  v_email text;
  v_domain public.identity_organisation_join_domains%rowtype;
begin
  if not public.identity_session_active(p_actor,p_session) then return; end if;
  select pg_catalog.lower(u.email collate "C") into v_email
    from auth.users u where u.id=p_actor and u.email_confirmed_at is not null
      and u.is_anonymous=false and (u.banned_until is null or u.banned_until<=now())
    for share;
  if not found or v_email is null or p_email is distinct from v_email
      or pg_catalog.char_length(v_email)>254 or v_email collate "C" !~ '^[^@[:space:]]+@[^@[:space:]]+$' then
    return;
  end if;
  select d.* into v_domain from public.identity_organisation_join_domains d
    where d.domain=pg_catalog.split_part(v_email,'@',2)
      and d.verified_at<=now() and d.expires_at>now()
    for share;
  if not found or not public.identity_session_active(p_actor,p_session) then return; end if;
  if exists (select from public.identity_memberships m where m.organisation_id=v_domain.organisation_id
      and m.user_id=p_actor) then return; end if;
  insert into public.identity_organisation_join_requests as previous
    (organisation_id,domain_id,user_id,expires_at,approval_verified_at,approval_evidence_digest)
    values(v_domain.organisation_id,v_domain.id,p_actor,v_domain.expires_at,v_domain.verified_at,v_domain.verification_sha256)
    on conflict (organisation_id,user_id) do update
      set domain_id=excluded.domain_id, request_id=excluded.request_id,
          requested_at=excluded.requested_at, expires_at=excluded.expires_at,
          approval_verified_at=excluded.approval_verified_at,
          approval_evidence_digest=excluded.approval_evidence_digest
      where previous.expires_at<=statement_timestamp()
        or previous.domain_id<>excluded.domain_id
        or previous.approval_verified_at<>excluded.approval_verified_at
        or previous.approval_evidence_digest<>excluded.approval_evidence_digest;
  if found then
    insert into public.identity_audit_log(user_id,action) values(p_actor,'organisation_domain_join_requested');
  end if;
end;
$join_request$;

create or replace function public.identity_review_domain_join_requests(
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
        and r.expires_at>now() and d.verified_at<=now() and d.expires_at>now()
        and r.approval_verified_at=d.verified_at
        and r.approval_evidence_digest=d.verification_sha256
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

-- This is a bounded manual operator action. Do not install a purge job;
-- the application runtime may not execute it or manipulate the records.
create function public.identity_purge_expired_domain_join_requests(p_limit integer default 100)
returns integer language plpgsql security invoker
set search_path='' set lock_timeout='2s'
as $purge$
declare removed integer;
begin
  if p_limit is null or p_limit not between 1 and 250 then
    raise exception using errcode='22023', message='Invalid domain request purge batch size';
  end if;
  with expired as (
    select r.request_id from public.identity_organisation_join_requests r
    join public.identity_organisation_join_domains d
      on d.id=r.domain_id and d.organisation_id=r.organisation_id
    where r.expires_at<=statement_timestamp()
      or d.expires_at<=statement_timestamp()
      or r.approval_verified_at<>d.verified_at
      or r.approval_evidence_digest<>d.verification_sha256
    order by r.expires_at,r.request_id limit p_limit for update of r skip locked
  )
  delete from public.identity_organisation_join_requests r using expired e
    where r.request_id=e.request_id;
  get diagnostics removed = row_count;
  return removed;
end;
$purge$;

revoke all on function public.identity_purge_expired_domain_join_requests(integer)
  from public, anon, authenticated, service_role, supabase_auth_admin;

commit;
