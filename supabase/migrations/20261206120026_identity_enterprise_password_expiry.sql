begin;

-- An operator enrolls exact customer accounts under the approved enterprise
-- policy. An absent enrollment leaves that account's behavior unchanged.
create table public.identity_enterprise_password_expiry (
  user_id uuid primary key references auth.users(id) on delete cascade,
  max_age_seconds integer not null check (max_age_seconds between 60 and 315360000),
  changed_at timestamptz check (isfinite(changed_at))
);
alter table public.identity_enterprise_password_expiry enable row level security;
revoke all on public.identity_enterprise_password_expiry
  from public,anon,authenticated,service_role,supabase_auth_admin;

create function public.identity_enterprise_password_current(p_user uuid)
returns boolean language sql stable security definer set search_path=''
as $fn$
  select not exists(
    select 1 from public.identity_enterprise_password_expiry p
    where p.user_id=p_user
      and not exists(select 1 from public.identity_global_roles g where g.user_id=p_user and g.role in ('admin','owner'))
      and (p.changed_at is null or p.changed_at>statement_timestamp()
        or p.changed_at+make_interval(secs=>p.max_age_seconds)<=statement_timestamp())
  );
$fn$;

-- Pinned Auth records this event in the committed password change
-- transaction after updating the credential. Cost rehashes never record it.
create function public.identity_observe_provider_password_change()
returns trigger language plpgsql security definer set search_path='' set lock_timeout='2s'
as $fn$
begin
  if new.payload->>'action'='user_updated_password' and new.payload->>'actor_via_sso'='false'
     and new.payload->>'actor_id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    update public.identity_enterprise_password_expiry
      set changed_at=statement_timestamp()
      where user_id=(new.payload->>'actor_id')::uuid;
  end if;
  return new;
end;
$fn$;
create trigger identity_observe_provider_password_change after insert on auth.audit_log_entries
  for each row execute function public.identity_observe_provider_password_change();

alter function public.identity_password_verification_attempt(jsonb) rename to identity_record_password_risk;
revoke all on function public.identity_record_password_risk(jsonb)
  from public,anon,authenticated,service_role,supabase_auth_admin;
create function public.identity_password_verification_attempt(event jsonb)
returns jsonb language plpgsql security definer set search_path='' set lock_timeout='2s'
as $fn$
declare
  risk jsonb;
  account_id uuid;
begin
  risk := public.identity_record_password_risk(event);
  if risk->>'decision'='continue' and event->'valid'='true'::jsonb then
    begin
      account_id := (event->>'user_id')::uuid;
    exception when invalid_text_representation then
      account_id := null;
    end;
    if account_id is null or not public.identity_enterprise_password_current(account_id) then
      return '{"decision":"reject","message":"Invalid login credentials","should_logout_user":false}';
    end if;
  end if;
  return risk;
end;
$fn$;

-- Existing Auth recovery can still issue its narrow provider session and
-- replace the password; protected Identity account calls remain unavailable
-- until the provider records the change.
create or replace function public.identity_session_active(p_user uuid,p_session uuid)
returns boolean language sql stable security definer set search_path=''
as $active$
  select p_user is not null and p_session is not null and exists(
    select 1 from auth.sessions s where s.id=p_session and s.user_id=p_user
      and (s.not_after is null or s.not_after>now())
  ) and not exists(
    select 1 from public.identity_owner_replacements where owner_user_id=p_user
  ) and public.identity_account_eligibility_active(p_user)
    and public.identity_enterprise_password_current(p_user);
$active$;

revoke all on function public.identity_enterprise_password_current(uuid),
  public.identity_observe_provider_password_change(),public.identity_password_verification_attempt(jsonb)
  from public,anon,authenticated,service_role,supabase_auth_admin;
grant execute on function public.identity_password_verification_attempt(jsonb) to supabase_auth_admin;

commit;
