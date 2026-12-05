begin;

-- These rows bind a dual-signed challenge to an existing first-party Auth
-- session. A pending replacement keeps Identity authorization closed.
create table public.identity_owner_replacement_requests (
  challenge_id uuid primary key references public.identity_owner_recovery_challenges(id),
  session_id uuid not null
);

create table public.identity_owner_replacements (
  owner_user_id uuid primary key,
  challenge_id uuid not null unique references public.identity_owner_replacement_requests(challenge_id),
  session_id uuid not null,
  until_at timestamptz not null
);

alter table public.identity_owner_replacement_requests enable row level security;
alter table public.identity_owner_replacements enable row level security;
revoke all on public.identity_owner_replacement_requests, public.identity_owner_replacements
  from public, anon, authenticated, service_role, supabase_auth_admin;

create function public.identity_issue_owner_replacement(
  p_owner uuid, p_enrollment uuid, p_session uuid, p_issuer text, p_evidence text
)
returns public.identity_owner_recovery_challenges
language plpgsql security invoker set search_path='' set lock_timeout='3s'
as $issue$
declare
  v_challenge public.identity_owner_recovery_challenges;
  v_binding text;
begin
  if p_session is null or p_evidence is null or p_evidence !~ '^[a-f0-9]{64}$' then return null; end if;
  if not exists (
    select 1 from auth.sessions s where s.id=p_session and s.user_id=p_owner and s.oauth_client_id is null
      and coalesce(s.aal::text,'aal1')='aal1' and (s.not_after is null or s.not_after>clock_timestamp())
  ) then return null; end if;
  v_binding := encode(sha256(convert_to(
    'trillionai.identity.owner-factor-replacement.v1:' || p_session::text || ':' || p_evidence, 'UTF8'
  )), 'hex');
  -- Record a standard signed challenge with an operation/session commitment.
  v_challenge := public.identity_issue_owner_recovery_challenge(p_owner, p_enrollment, p_issuer, v_binding);
  if v_challenge.id is null then return null; end if;
  insert into public.identity_owner_replacement_requests values (v_challenge.id, p_session);
  return v_challenge;
end
$issue$;

-- Reject newly authenticated sessions while a replacement is pending.
-- The user-row lock orders this check with the operator's session revocation.
create function public.identity_owner_replacement_session_gate()
returns trigger language plpgsql security definer set search_path=''
as $gate$
declare
  v_window public.identity_owner_replacements;
begin
  if tg_op='INSERT' then
    perform 1 from auth.users where id=new.user_id for key share;
  end if;
  select * into v_window from public.identity_owner_replacements where owner_user_id=new.user_id;
  if found then
    if tg_op='INSERT' or new.id<>v_window.session_id or v_window.until_at<=clock_timestamp()
      or not exists (
        select 1 from public.identity_owner_recovery_challenges c
        join public.identity_owner_recovery_enrollments e on e.id=c.enrollment_id and e.owner_user_id=c.owner_user_id
        join public.identity_global_roles g on g.user_id=e.owner_user_id
        where c.id=v_window.challenge_id and e.revoked_at is null and g.role='owner'
      ) then
      raise exception using errcode='42501', message='Account authentication is restricted during owner recovery';
    end if;
  end if;
  return new;
end
$gate$;

create trigger identity_owner_replacement_session_insert
  before insert on auth.sessions for each row
  execute function public.identity_owner_replacement_session_gate();
create trigger identity_owner_replacement_session_upgrade
  before update of aal, factor_id on auth.sessions for each row
  execute function public.identity_owner_replacement_session_gate();

create or replace function public.identity_session_active(p_user uuid,p_session uuid)
returns boolean language sql stable security definer set search_path=''
as $active$
 select p_user is not null and p_session is not null and exists(
   select 1 from auth.sessions s
   where s.id=p_session and s.user_id=p_user
     and (s.not_after is null or s.not_after>now())
 ) and not exists (
   select 1 from public.identity_owner_replacements where owner_user_id=p_user
 )
$active$;

-- Invoker-only. A historical proof receipt cannot authorize this change.
-- The receipt must be created by the trusted verifier in this transaction.
create function public.identity_start_owner_replacement(p_challenge uuid)
returns boolean language plpgsql security invoker set search_path='' set lock_timeout='3s'
as $start$
declare
  v_owner uuid;
  v_session uuid;
  v_until timestamptz;
  v_enrollment uuid;
  v_existing uuid;
  v_previous_challenge uuid;
  v_previous_until timestamptz;
begin
  select c.owner_user_id,r.session_id,to_timestamp(c.expires_at_ms / 1000.0),c.enrollment_id
    into v_owner,v_session,v_until,v_enrollment
  from public.identity_owner_replacement_requests r
    join public.identity_owner_recovery_challenges c on c.id=r.challenge_id
    join public.identity_owner_recovery_proof_receipts p on p.challenge_id=r.challenge_id
  where r.challenge_id=p_challenge and p.xmin=pg_current_xact_id()::xid;
  if not found then return false; end if;

  perform 1 from auth.users where id=v_owner for update;
  if not found then return false; end if;

  perform 1 from public.identity_owner_recovery_enrollments e
    join public.identity_global_roles g on g.user_id=e.owner_user_id
    where e.id=v_enrollment and e.owner_user_id=v_owner and e.revoked_at is null and g.role='owner'
    for share of e,g;
  if not found then return false; end if;

  perform 1 from auth.sessions s where s.id=v_session and s.user_id=v_owner and s.oauth_client_id is null
    and coalesce(s.aal::text,'aal1')='aal1' and (s.not_after is null or s.not_after>clock_timestamp())
    for update;
  if not found or v_until<=clock_timestamp() then return false; end if;

  select session_id,challenge_id,until_at into v_existing,v_previous_challenge,v_previous_until
    from public.identity_owner_replacements where owner_user_id=v_owner;
  if v_existing is distinct from v_session then
    if v_existing is not null or not exists (
      select 1 from auth.mfa_factors where user_id=v_owner and factor_type='totp' and status='verified'
    ) or exists (
      select 1 from auth.mfa_factors where user_id=v_owner and factor_type<>'totp'
    ) then return false; end if;
    insert into public.identity_owner_replacements values (v_owner,p_challenge,v_session,v_until);
    delete from auth.sessions where user_id=v_owner and id<>v_session;
    delete from auth.mfa_factors where user_id=v_owner and factor_type='totp';
  else
    -- A fresh dual proof may renew the same held AAL1 session after a timeout.
    if p_challenge=v_previous_challenge or v_until<=v_previous_until then return false; end if;
    update public.identity_owner_replacements
      set challenge_id=p_challenge,until_at=v_until where owner_user_id=v_owner;
  end if;
  insert into public.identity_audit_log(user_id,action) values (v_owner,'owner_factor_replacement_started');
  return true;
end
$start$;

-- Only a TOTP factor verified by Auth on the exact recovery session survives.
-- Revoke that session too, before re-enabling ordinary sign-in.
create function public.identity_finish_owner_replacement(p_challenge uuid, p_factor uuid)
returns boolean language plpgsql security invoker set search_path='' set lock_timeout='3s'
as $finish$
declare
  v_window public.identity_owner_replacements;
begin
  select * into v_window from public.identity_owner_replacements where challenge_id=p_challenge;
  if not found then return false; end if;
  perform 1 from auth.users where id=v_window.owner_user_id for update;
  if not found then return false; end if;

  perform 1 from public.identity_owner_replacements where challenge_id=p_challenge for update;
  if not found then return false; end if;

  perform 1 from public.identity_owner_recovery_challenges c
    join public.identity_owner_recovery_enrollments e on e.id=c.enrollment_id and e.owner_user_id=c.owner_user_id
    join public.identity_global_roles g on g.user_id=e.owner_user_id
    where c.id=p_challenge and e.revoked_at is null and g.role='owner'
    for share of e,g;
  if not found then return false; end if;

  perform 1 from auth.sessions s where s.id=v_window.session_id and s.user_id=v_window.owner_user_id
    and s.oauth_client_id is null and s.aal::text='aal2' and s.factor_id=p_factor
    and (s.not_after is null or s.not_after>clock_timestamp())
    for update;
  if not found then return false; end if;

  perform 1 from auth.mfa_factors f
    where f.id=p_factor and f.user_id=v_window.owner_user_id and f.factor_type='totp' and f.status='verified'
    for share;
  if not found then return false; end if;

  delete from auth.sessions where user_id=v_window.owner_user_id;
  delete from auth.mfa_factors where user_id=v_window.owner_user_id and id<>p_factor;
  insert into public.identity_audit_log(user_id,action)
    values (v_window.owner_user_id,'owner_factor_replacement_completed');
  delete from public.identity_owner_replacements where challenge_id=p_challenge;
  return true;
end
$finish$;

revoke all on function public.identity_issue_owner_replacement(uuid,uuid,uuid,text,text),
  public.identity_start_owner_replacement(uuid), public.identity_finish_owner_replacement(uuid,uuid),
  public.identity_owner_replacement_session_gate()
  from public, anon, authenticated, service_role, supabase_auth_admin;

commit;
