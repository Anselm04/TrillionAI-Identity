begin;
create table public.identity_revoked_guardian_evidence (
  evidence_sha256 text primary key check (evidence_sha256 ~ '^[a-f0-9]{64}$'),
  revoked_at timestamptz not null default statement_timestamp()
);
alter table public.identity_revoked_guardian_evidence enable row level security;
revoke all on public.identity_revoked_guardian_evidence from public,anon,authenticated,service_role,supabase_auth_admin;

-- Serialize revocation and eligibility writes, including first-time admission.
create function public.identity_guardian_evidence_guard()
returns trigger language plpgsql security definer set search_path='' set lock_timeout='2s'
as $fn$
begin
  if new.guardian_evidence_sha256 is not null and new.revoked_at is null then
    lock table public.identity_revoked_guardian_evidence in share mode;
    if exists(select 1 from public.identity_revoked_guardian_evidence
      where evidence_sha256=new.guardian_evidence_sha256) then
      raise exception using errcode='42501',message='Guardian evidence unavailable';
    end if;
  end if;
  return new;
end;
$fn$;
create trigger identity_guardian_evidence_guard before insert or update
on public.identity_account_eligibility_decisions for each row
execute function public.identity_guardian_evidence_guard();

-- Independently authorized operator only. The existing active-session
-- boundary denies revoked decisions; do not delete accounts or their assets.
create function public.identity_revoke_guardian_evidence(p_digest text)
returns boolean language plpgsql security invoker set search_path='' set lock_timeout='2s'
as $fn$
declare added text;
begin
  if p_digest is null or p_digest !~ '^[a-f0-9]{64}$' then return false; end if;
  lock table public.identity_revoked_guardian_evidence in share row exclusive mode;
  insert into public.identity_revoked_guardian_evidence(evidence_sha256)
    values(p_digest) on conflict do nothing returning evidence_sha256 into added;
  if added is null then return true; end if;
  with revoked as (
    update public.identity_account_eligibility_decisions
      set revoked_at=statement_timestamp()
      where guardian_evidence_sha256=p_digest and revoked_at is null
      returning account_id
  )
  insert into public.identity_audit_log(user_id,action)
    select distinct account_id,'guardian_evidence_revoked' from revoked where account_id is not null;
  return true;
end;
$fn$;
revoke all on function public.identity_guardian_evidence_guard(),
 public.identity_revoke_guardian_evidence(text)
 from public,anon,authenticated,service_role,supabase_auth_admin;
commit;
