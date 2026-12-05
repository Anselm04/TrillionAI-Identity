begin;

-- Operator-owned configuration. Initial state is off (no seeded row).
create table public.identity_signup_waitlist_policy (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
create table public.identity_signup_waitlist (
  email text primary key check (
    length(email) <= 254 and email collate "C" ~ '^[!-~]+$' and
    email ~ '^[^@[:space:]]+@[^@[:space:]]+$' and email = lower(email collate "C")
  ),
  requested_at timestamptz not null,
  expires_at timestamptz not null,
  check (expires_at > requested_at and expires_at - requested_at <= interval '720 hours')
);
create index identity_signup_waitlist_expiry on public.identity_signup_waitlist (expires_at, email);
alter table public.identity_signup_waitlist_policy enable row level security;
alter table public.identity_signup_waitlist enable row level security;
revoke all on public.identity_signup_waitlist_policy, public.identity_signup_waitlist
  from public, anon, authenticated, service_role, supabase_auth_admin;

-- The future public API must confirm purpose and apply a rate limit before
-- calling intake. This RPC never reports existing records and sends no email.
create function public.identity_request_signup_waitlist(p_email text)
returns void language plpgsql security definer
set search_path = '' set lock_timeout = '2s'
as $request$
declare
  address text := lower(btrim(p_email) collate "C");
  recorded_at timestamptz := statement_timestamp();
begin
  if address is null or length(address) > 254
    or address collate "C" !~ '^[!-~]+$' or address !~ '^[^@[:space:]]+@[^@[:space:]]+$'
    or not exists(select 1 from public.identity_signup_waitlist_policy where singleton and enabled)
    or not exists(select 1 from public.identity_signup_admission_policy where singleton and required)
  then return; end if;

  insert into public.identity_signup_waitlist (email, requested_at, expires_at)
    values (address, recorded_at, recorded_at + interval '720 hours')
  on conflict (email) do update
    set requested_at=excluded.requested_at, expires_at=excluded.expires_at
    where identity_signup_waitlist.expires_at <= recorded_at;
end
$request$;

revoke all on function public.identity_request_signup_waitlist(text)
  from public, anon, authenticated, service_role, supabase_auth_admin;
grant execute on function public.identity_request_signup_waitlist(text) to service_role;

-- For a trusted database operator. No runtime role may list or purge rows.
-- The caller can repeat bounded batches under its approved retention process.
create function public.identity_purge_expired_signup_waitlist(p_limit integer default 500)
returns integer language plpgsql security invoker set search_path = '' set lock_timeout = '2s'
as $purge$
declare
  removed integer;
begin
  if p_limit is null or p_limit not between 1 and 5000 then
    raise exception using errcode='22023', message='Invalid waitlist purge batch size';
  end if;
  with expired as (
    select w.email from public.identity_signup_waitlist w
    where w.expires_at <= statement_timestamp()
    order by w.expires_at, w.email limit p_limit for update skip locked
  )
  delete from public.identity_signup_waitlist w using expired e where w.email=e.email;
  get diagnostics removed = row_count;
  return removed;
end
$purge$;

revoke all on function public.identity_purge_expired_signup_waitlist(integer)
  from public, anon, authenticated, service_role, supabase_auth_admin;

commit;
