-- Adapted from the owner Supabase before-user-created hook example.
-- Only the Auth provider invokes the hook. Product clients cannot configure it.
create table public.identity_signup_domains (
  domain text primary key check (
    length(domain) <= 253 and domain ~
      '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?([.][a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$'
  ),
  policy text not null check (policy in ('allow', 'deny'))
);
alter table public.identity_signup_domains enable row level security;
revoke all on public.identity_signup_domains from public, anon, authenticated, service_role, supabase_auth_admin;
grant select on public.identity_signup_domains to service_role;

create function public.identity_before_user_created(event jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $fn$
declare
  address text := event->'user'->>'email';
  matched_policy text;
  has_allowlist boolean;
begin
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
grant usage on schema public to supabase_auth_admin;
grant execute on function public.identity_before_user_created(jsonb) to supabase_auth_admin;
