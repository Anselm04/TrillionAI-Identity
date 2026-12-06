begin;
-- Product owners and legal operators approve individual capabilities, not
-- blanket access. No policy rows are provisioned automatically.
create table public.identity_child_product_policy (
 product text not null check(product ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
 capability text not null check(capability ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
 policy_version text not null check(policy_version ~ '^[a-zA-Z0-9_-]{1,64}$'),
 allow_minors boolean not null default false,
 primary key(product,capability,policy_version)
);
alter table public.identity_child_product_policy enable row level security;
revoke all on public.identity_child_product_policy from public,anon,authenticated,service_role,supabase_auth_admin;

-- Trusted product backends supply the verified session and fixed capability
-- identifier. Missing classification or policy never grants access.
create function public.identity_product_eligibility_allowed(
 p_user uuid,p_session uuid,p_product text,p_capability text
) returns boolean language sql stable security definer set search_path=''
as $fn$
 select coalesce(public.identity_session_active(p_user,p_session),false) and exists(
  select 1 from public.identity_account_eligibility_policy p
  join public.identity_account_eligibility_decisions d on d.policy_version=p.policy_version
  join public.identity_child_product_policy c on c.policy_version=p.policy_version
  where d.account_id=p_user and d.revoked_at is null and d.valid_until>statement_timestamp()
    and c.product=p_product and c.capability=p_capability
    and (d.classification='adult' or (p.allow_minors and c.allow_minors and d.guardian_evidence_sha256 is not null))
 );
$fn$;
revoke all on function public.identity_product_eligibility_allowed(uuid,uuid,text,text)
 from public,anon,authenticated,service_role,supabase_auth_admin;
grant execute on function public.identity_product_eligibility_allowed(uuid,uuid,text,text) to service_role;
commit;
