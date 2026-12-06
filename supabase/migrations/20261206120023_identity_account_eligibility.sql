begin;

-- The authorized operator turns the policy on by selecting an approved
-- version. This schema stores attestations, not birth dates or legal rules.
create table public.identity_account_eligibility_policy (
  singleton boolean primary key default true check (singleton),
  policy_version text not null check (policy_version ~ '^[a-zA-Z0-9_-]{1,64}$'),
  allow_minors boolean not null
);
create table public.identity_account_eligibility_decisions (
  decision_id uuid primary key default gen_random_uuid(),
  policy_version text not null check (policy_version ~ '^[a-zA-Z0-9_-]{1,64}$'),
  email_sha256 text not null check (email_sha256 ~ '^[0-9a-f]{64}$'),
  evidence_sha256 text not null check (evidence_sha256 ~ '^[0-9a-f]{64}$'),
  classification text not null check (classification in ('adult','minor')),
  guardian_evidence_sha256 text check (guardian_evidence_sha256 ~ '^[0-9a-f]{64}$'),
  account_id uuid references auth.users(id) on delete cascade,
  valid_until timestamptz not null check (isfinite(valid_until)),
  revoked_at timestamptz,
  check ((classification='minor')=(guardian_evidence_sha256 is not null)),
  check (guardian_evidence_sha256 is distinct from evidence_sha256),
  unique(policy_version,email_sha256),
  unique(policy_version,account_id)
);
alter table public.identity_account_eligibility_policy enable row level security;
alter table public.identity_account_eligibility_decisions enable row level security;
revoke all on public.identity_account_eligibility_policy, public.identity_account_eligibility_decisions
  from public,anon,authenticated,service_role,supabase_auth_admin;

-- Called only by a separately controlled database operator after verifying
-- the actual evidence. Existing accounts are bound against canonical Auth.
create function public.identity_record_account_eligibility(
  p_policy text,p_email_sha256 text,p_evidence text,p_classification text,
  p_guardian_evidence text,p_valid_until timestamptz,p_account uuid
)
returns uuid language plpgsql security invoker set search_path='' set lock_timeout='2s'
as $fn$
declare
  decision uuid;
  address text;
begin
  if p_valid_until is null or p_valid_until<=clock_timestamp() or p_policy is null then return null; end if;
  if p_account is not null then
    select email into address from auth.users where id=p_account and email_confirmed_at is not null
      and deleted_at is null for update;
    if not found or address is null or
       encode(sha256(convert_to(lower(address collate "C"),'UTF8')),'hex') is distinct from p_email_sha256
       then return null; end if;
  end if;

  insert into public.identity_account_eligibility_decisions(
    policy_version,email_sha256,evidence_sha256,classification,guardian_evidence_sha256,valid_until,account_id)
  values(p_policy,p_email_sha256,p_evidence,p_classification,p_guardian_evidence,p_valid_until,p_account)
  on conflict(policy_version,email_sha256) do update
    set evidence_sha256=excluded.evidence_sha256,classification=excluded.classification,
      guardian_evidence_sha256=excluded.guardian_evidence_sha256,valid_until=excluded.valid_until,
      account_id=coalesce(identity_account_eligibility_decisions.account_id,excluded.account_id),
      revoked_at=null
    where identity_account_eligibility_decisions.account_id is null
       or identity_account_eligibility_decisions.account_id=excluded.account_id
  returning decision_id into decision;
  return decision;
end;
$fn$;

create function public.identity_account_eligibility_active(p_account uuid)
returns boolean language sql stable security definer set search_path=''
as $fn$
  select not exists(select 1 from public.identity_account_eligibility_policy)
    or exists(select 1 from public.identity_global_roles where user_id=p_account and role in ('admin','owner'))
    or exists(
      select 1 from public.identity_account_eligibility_policy p
      join public.identity_account_eligibility_decisions d on d.policy_version=p.policy_version
      where d.account_id=p_account and d.revoked_at is null and d.valid_until>statement_timestamp()
        and (d.classification='adult' or (p.allow_minors and d.guardian_evidence_sha256 is not null))
    );
$fn$;

create function public.identity_bind_account_eligibility()
returns trigger language plpgsql security definer set search_path='' set lock_timeout='2s'
as $fn$
declare
  policy public.identity_account_eligibility_policy%rowtype;
begin
  select * into policy from public.identity_account_eligibility_policy where singleton;
  if not found then return new; end if;
  if new.email is null or length(new.email)>254 then
    raise exception using errcode='42501',message='Account creation is unavailable';
  end if;
  update public.identity_account_eligibility_decisions set account_id=new.id
    where policy_version=policy.policy_version and account_id is null
      and email_sha256=encode(sha256(convert_to(lower(new.email collate "C"),'UTF8')),'hex')
      and revoked_at is null and valid_until>statement_timestamp()
      and (classification='adult' or (policy.allow_minors and guardian_evidence_sha256 is not null));
  if not found then raise exception using errcode='42501',message='Account creation is unavailable'; end if;
  return new;
end;
$fn$;
create trigger identity_bind_account_eligibility after insert on auth.users
  for each row execute function public.identity_bind_account_eligibility();

create function public.identity_enforce_account_eligibility()
returns trigger language plpgsql security definer set search_path=''
as $fn$
begin
  if not public.identity_account_eligibility_active(new.user_id) then
    raise exception using errcode='42501',message='Account authentication is unavailable';
  end if;
  return new;
end;
$fn$;
create trigger identity_enforce_account_eligibility before insert on auth.sessions
  for each row execute function public.identity_enforce_account_eligibility();
create trigger identity_enforce_refreshed_account_eligibility before update of refreshed_at on auth.sessions
  for each row execute function public.identity_enforce_account_eligibility();

-- The established first-party session inventory remains the protected API
-- entry point. Preserve the independent owner replacement hold.
create or replace function public.identity_session_active(p_user uuid,p_session uuid)
returns boolean language sql stable security definer set search_path=''
as $active$
  select p_user is not null and p_session is not null and exists(
    select 1 from auth.sessions s where s.id=p_session and s.user_id=p_user
      and (s.not_after is null or s.not_after>now())
  ) and not exists(
    select 1 from public.identity_owner_replacements where owner_user_id=p_user
  ) and public.identity_account_eligibility_active(p_user);
$active$;

revoke all on function public.identity_record_account_eligibility(text,text,text,text,text,timestamptz,uuid),
  public.identity_account_eligibility_active(uuid),public.identity_bind_account_eligibility(),
  public.identity_enforce_account_eligibility()
  from public,anon,authenticated,service_role,supabase_auth_admin;

commit;
