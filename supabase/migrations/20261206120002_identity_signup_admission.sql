begin;

-- No policy row is provisioned by this migration. Only an approved operator
-- may configure admission; it neither verifies contact nor grants membership.
create table public.identity_signup_admission_policy (
  singleton boolean primary key default true check (singleton),
  required boolean not null default false
);
create table public.identity_signup_admissions (
  email_sha256 text primary key check (email_sha256 ~ '^[0-9a-f]{64}$'),
  starts_at timestamptz not null,
  expires_at timestamptz not null,
  check (expires_at > starts_at and expires_at - starts_at <= interval '720 hours')
);
alter table public.identity_signup_admission_policy enable row level security;
alter table public.identity_signup_admissions enable row level security;
revoke all on public.identity_signup_admission_policy, public.identity_signup_admissions
  from public, anon, authenticated, service_role, supabase_auth_admin;

-- Keep the existing provider entry point and domain decision. An approval can
-- never override a denied domain or the provider's own email verification.
create or replace function public.identity_before_user_created(event jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $fn$
declare
  address text := event->'user'->>'email';
  matched_policy text;
  has_allowlist boolean;
begin
  if exists(select 1 from public.identity_signup_admission_policy where singleton and required) then
    if address is null or length(address) > 254 or address collate "C" !~ '^[!-~]+$'
      or address !~ '^[^@[:space:]]+@[^@[:space:]]+$'
      or not exists (
        select 1 from public.identity_signup_admissions a
        where a.email_sha256 = encode(sha256(convert_to(lower(address collate "C"), 'UTF8')), 'hex')
          and a.starts_at <= statement_timestamp() and a.expires_at > statement_timestamp()
      ) then
      return jsonb_build_object('error',jsonb_build_object(
        'http_code',403,'message','Account creation is not available.'
      ));
    end if;
  end if;

  if not exists(select 1 from public.identity_signup_domains) then return '{}'::jsonb; end if;
  if address is not null and length(address) <= 254 and address ~ '^[^@[:space:]]+@[^@[:space:]]+$' then
    select domain_policy.policy into matched_policy
      from public.identity_signup_domains domain_policy
     where domain_policy.domain = lower(split_part(address,'@',2) collate "C");
  end if;
  select exists(select 1 from public.identity_signup_domains where policy='allow') into has_allowlist;
  if matched_policy = 'allow' or (not has_allowlist and matched_policy is null) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error',jsonb_build_object(
    'http_code',403,'message','Account creation is not available for this email domain.'
  ));
end;
$fn$;

revoke all on function public.identity_before_user_created(jsonb)
  from public, anon, authenticated, service_role, supabase_auth_admin;
grant execute on function public.identity_before_user_created(jsonb) to supabase_auth_admin;

commit;
