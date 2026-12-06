begin;

create table public.identity_migration_signup_batches (
  batch_id uuid primary key,
  source text not null check (source ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  evidence_sha256 text not null unique check (evidence_sha256 ~ '^[0-9a-f]{64}$'),
  admissions_sha256 text not null check (admissions_sha256 ~ '^[0-9a-f]{64}$'),
  account_count integer not null check (account_count between 1 and 1000),
  expires_at timestamptz not null
);
alter table public.identity_migration_signup_batches enable row level security;
revoke all on public.identity_migration_signup_batches
  from public,anon,authenticated,service_role,supabase_auth_admin;

-- The independent operator must authenticate the origin and exact signed
-- manifest bytes. The operation grants only the existing signup admission.
create function public.identity_record_migration_signup_admissions(
  p_batch uuid,p_source text,p_evidence text,p_emails text[],p_until timestamptz
)
returns boolean language plpgsql security invoker set search_path='' set lock_timeout='2s'
as $fn$
declare
  existing public.identity_migration_signup_batches%rowtype;
  count_rows integer := cardinality(p_emails);
  count_inserted integer;
  admissions_digest text;
  at_time timestamptz := statement_timestamp();
begin
  if p_batch is null or count_rows is null or count_rows not between 1 and 1000
    or p_until is null or p_until<=at_time or p_until>at_time+interval '24 hours'
    or not exists(select 1 from public.identity_signup_admission_policy where singleton and required)
    or exists(select 1 from unnest(p_emails) as e(email_digest) where e.email_digest is null or e.email_digest !~ '^[0-9a-f]{64}$')
    or (select count(distinct e.email_digest) from unnest(p_emails) as e(email_digest))<>count_rows then return false; end if;

  select encode(sha256(convert_to(string_agg(e.email_digest,'' order by e.email_digest collate "C"),'UTF8')),'hex')
    into admissions_digest from unnest(p_emails) as e(email_digest);
  insert into public.identity_migration_signup_batches(batch_id,source,evidence_sha256,admissions_sha256,account_count,expires_at)
    values(p_batch,p_source,p_evidence,admissions_digest,count_rows,p_until) on conflict(batch_id) do nothing;
  if not found then
    select * into existing from public.identity_migration_signup_batches where batch_id=p_batch;
    return existing.source=p_source and existing.evidence_sha256=p_evidence and existing.admissions_sha256=admissions_digest
      and existing.account_count=count_rows and existing.expires_at=p_until;
  end if;
  insert into public.identity_signup_admissions(email_sha256,starts_at,expires_at)
    select e.email_digest,at_time,p_until from unnest(p_emails) as e(email_digest) order by e.email_digest
    on conflict do nothing;
  get diagnostics count_inserted=row_count;
  if count_inserted<>count_rows then
    raise exception using errcode='23505',message='Migration batch overlaps existing signup admissions';
  end if;
  insert into public.identity_audit_log(action) values('migration_signup_admissions_recorded');
  return true;
end;
$fn$;
revoke all on function public.identity_record_migration_signup_admissions(uuid,text,text,text[],timestamptz)
  from public,anon,authenticated,service_role,supabase_auth_admin;

commit;
