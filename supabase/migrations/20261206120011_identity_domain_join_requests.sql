begin;

-- The trusted database operator records approved exact-domain evidence.
-- The application cannot register domains or inspect their evidence.
create table public.identity_organisation_join_domains (
  id uuid not null default pg_catalog.gen_random_uuid(),
  organisation_id uuid not null references public.identity_organisations(id) on delete cascade,
  domain text not null unique check (
    pg_catalog.char_length(domain) between 3 and 253
    and domain collate "C" ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$'
  ),
  verification_sha256 text not null check (verification_sha256 ~ '^[0-9a-f]{64}$'),
  verified_at timestamptz not null,
  expires_at timestamptz not null check (
    expires_at > verified_at and expires_at - verified_at <= interval '2160 hours'
  ),
  primary key(id, organisation_id)
);

create table public.identity_organisation_join_requests (
  organisation_id uuid not null,
  domain_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  requested_at timestamptz not null default now(),
  foreign key (domain_id,organisation_id)
    references public.identity_organisation_join_domains(id,organisation_id) on delete cascade,
  primary key (organisation_id,user_id)
);

alter table public.identity_organisation_join_domains enable row level security;
alter table public.identity_organisation_join_requests enable row level security;
revoke all on public.identity_organisation_join_domains, public.identity_organisation_join_requests
  from public, anon, authenticated, service_role, supabase_auth_admin;

-- This endpoint never adds membership, exposes domain matches, or
-- registers a domain. Only a separately authorized invitation can join.
create function public.identity_request_domain_join(p_actor uuid, p_session uuid, p_email text)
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
  insert into public.identity_organisation_join_requests(organisation_id,domain_id,user_id)
    values(v_domain.organisation_id,v_domain.id,p_actor) on conflict do nothing;
  if found then
    insert into public.identity_audit_log(user_id,action) values(p_actor,'organisation_domain_join_requested');
  end if;
end;
$join_request$;

revoke all on function public.identity_request_domain_join(uuid,uuid,text)
  from public, anon, authenticated, service_role, supabase_auth_admin;
grant execute on function public.identity_request_domain_join(uuid,uuid,text) to service_role;

commit;
