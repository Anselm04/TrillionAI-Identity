begin;

-- Operator-only preparation. There is intentionally no app role, reset,
-- session issuance, or provider mutation in this migration.
create table public.identity_owner_recovery_enrollments (
  id uuid primary key,
  owner_user_id uuid not null,
  claimant_key text not null check (claimant_key ~ '^[0-9a-f]{64}$'),
  approver_key text not null check (approver_key ~ '^[0-9a-f]{64}$'),
  enrolled_at timestamptz not null default clock_timestamp(),
  revoked_at timestamptz check (revoked_at >= enrolled_at),
  unique (id, owner_user_id),
  check (claimant_key <> approver_key)
);
create unique index identity_owner_recovery_one_active_enrollment
  on public.identity_owner_recovery_enrollments(owner_user_id)
  where revoked_at is null;

create table public.identity_owner_recovery_challenges (
  id uuid primary key,
  owner_user_id uuid not null,
  enrollment_id uuid not null,
  issuer text not null check (length(issuer) <= 2048 and issuer ~ '^https://[^/@?#[:space:]]+/auth/v1$'),
  issued_at_ms bigint not null check (issued_at_ms between 0 and 253402300799999),
  expires_at_ms bigint not null check (expires_at_ms between 0 and 253402300799999),
  evidence_sha256 text not null check (evidence_sha256 ~ '^[0-9a-f]{64}$'),
  check (expires_at_ms - issued_at_ms between 1 and 900000),
  foreign key (enrollment_id, owner_user_id)
    references public.identity_owner_recovery_enrollments(id, owner_user_id)
);

create table public.identity_owner_recovery_proof_receipts (
  challenge_id uuid primary key references public.identity_owner_recovery_challenges(id),
  transcript_sha256 text not null check (transcript_sha256 ~ '^[0-9a-f]{64}$'),
  audit_event_id bigint not null unique references public.identity_audit_log(id),
  recorded_at timestamptz not null default clock_timestamp()
);

alter table public.identity_owner_recovery_enrollments enable row level security;
alter table public.identity_owner_recovery_challenges enable row level security;
alter table public.identity_owner_recovery_proof_receipts enable row level security;
revoke all on public.identity_owner_recovery_enrollments,
  public.identity_owner_recovery_challenges,
  public.identity_owner_recovery_proof_receipts
  from public, anon, authenticated, service_role;

-- Records the digest of an already verified proof. This function does not
-- verify signatures or authorize a reset. Do not grant it to runtime roles.
create function public.identity_record_owner_recovery_proof(
  p_challenge uuid, p_owner uuid, p_enrollment uuid, p_transcript_sha256 text
)
returns boolean
language plpgsql security invoker set search_path = '' set lock_timeout = '3s'
as $record$
declare
  v_issued bigint;
  v_expires bigint;
  v_now bigint;
  v_audit bigint;
begin
  if p_transcript_sha256 is null or p_transcript_sha256 !~ '^[0-9a-f]{64}$' then
    return false;
  end if;

  select c.issued_at_ms,c.expires_at_ms into v_issued,v_expires
    from public.identity_owner_recovery_challenges c
    where c.id=p_challenge and c.owner_user_id=p_owner and c.enrollment_id=p_enrollment
    for update;
  if not found then return false; end if;

  perform 1 from public.identity_owner_recovery_enrollments e
    join public.identity_global_roles g on g.user_id=e.owner_user_id
    where e.id=p_enrollment and e.owner_user_id=p_owner
      and e.revoked_at is null and g.role='owner'
    for share of e,g;
  if not found then return false; end if;

  v_now := floor(extract(epoch from clock_timestamp())*1000)::bigint;
  if v_now < v_issued or v_now >= v_expires or exists (
    select 1 from public.identity_owner_recovery_proof_receipts r where r.challenge_id=p_challenge
  ) then return false; end if;

  insert into public.identity_audit_log(user_id,action)
    values(p_owner,'owner_recovery_proof_recorded') returning id into v_audit;
  insert into public.identity_owner_recovery_proof_receipts(challenge_id,transcript_sha256,audit_event_id)
    values(p_challenge,p_transcript_sha256,v_audit);
  return true;
end
$record$;
revoke all on function public.identity_record_owner_recovery_proof(uuid,uuid,uuid,text)
  from public, anon, authenticated, service_role;

commit;
