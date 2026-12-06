begin;

create table public.identity_credential_breach_sources (
  source text primary key check (source ~ '^[a-z0-9][a-z0-9_-]{2,47}$'),
  enabled boolean not null default false,
  evidence_max_age_seconds integer not null check (evidence_max_age_seconds between 60 and 31536000)
);
create table public.identity_credential_breach_evidence (
  source text not null references public.identity_credential_breach_sources(source),
  evidence_sha256 text not null check (evidence_sha256 ~ '^[0-9a-f]{64}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  observed_at timestamptz not null,
  recorded_at timestamptz not null default statement_timestamp(),
  primary key(source,evidence_sha256)
);
alter table public.identity_credential_breach_sources enable row level security;
alter table public.identity_credential_breach_evidence enable row level security;
revoke all on public.identity_credential_breach_sources,public.identity_credential_breach_evidence
  from public,anon,authenticated,service_role,supabase_auth_admin;

-- Independent operator input after authenticating source, exact subject
-- and evidence bytes. This consumes no password or verifier and does not
-- autonomously suspend an account or deliver an alert.
create function public.identity_record_credential_breach(
  p_user uuid,p_source text,p_evidence_sha256 text,p_observed_at timestamptz
)
returns boolean language plpgsql security invoker set search_path='' set lock_timeout='2s'
as $fn$
declare
  cutoff integer;
  added text;
begin
  select evidence_max_age_seconds into cutoff from public.identity_credential_breach_sources
    where source=p_source and enabled for share;
  if not found or p_observed_at is null or p_observed_at>statement_timestamp()
    or p_observed_at<statement_timestamp()-make_interval(secs=>cutoff)
    or p_evidence_sha256 is null or p_evidence_sha256 !~ '^[0-9a-f]{64}$'
    or not exists(select 1 from auth.users where id=p_user and deleted_at is null) then return false; end if;
  insert into public.identity_credential_breach_evidence(source,evidence_sha256,user_id,observed_at)
    values(p_source,p_evidence_sha256,p_user,p_observed_at)
    on conflict do nothing returning evidence_sha256 into added;
  if added is null then
    return exists(select 1 from public.identity_credential_breach_evidence e
      where e.source=p_source and e.evidence_sha256=p_evidence_sha256
        and e.user_id=p_user and e.observed_at=p_observed_at);
  end if;
  insert into public.identity_audit_log(user_id,action)
    values(p_user,'credential_breach_evidence_recorded');
  return true;
end;
$fn$;
revoke all on function public.identity_record_credential_breach(uuid,text,text,timestamptz)
  from public,anon,authenticated,service_role,supabase_auth_admin;

commit;
