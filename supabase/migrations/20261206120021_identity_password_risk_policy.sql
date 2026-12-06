begin;

-- This optional policy is set by the database operator. An absent row
-- leaves provider behavior unchanged. Neither knob grants authorization.
create table public.identity_password_risk_policy (
  singleton boolean primary key default true check (singleton),
  failure_window_seconds integer not null check (failure_window_seconds between 60 and 3600),
  lockout_after integer check (lockout_after between 3 and 100),
  lockout_seconds integer check (lockout_seconds between 30 and 900),
  alert_after integer check (alert_after between 1 and 100),
  check ((lockout_after is null) = (lockout_seconds is null)),
  check (lockout_after is not null or alert_after is not null)
);
create table public.identity_password_risk_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  failures integer not null default 0 check (failures between 0 and 100),
  window_until timestamptz not null,
  locked_until timestamptz
);
create index identity_password_risk_expiry on public.identity_password_risk_state(window_until, user_id);
alter table public.identity_password_risk_policy enable row level security;
alter table public.identity_password_risk_state enable row level security;
revoke all on public.identity_password_risk_policy, public.identity_password_risk_state
  from public, anon, authenticated, service_role, supabase_auth_admin;

create function public.identity_password_verification_attempt(event jsonb)
returns jsonb language plpgsql security definer set search_path = '' set lock_timeout = '1s'
as $fn$
declare
  rule public.identity_password_risk_policy%rowtype;
  state public.identity_password_risk_state%rowtype;
  account_id uuid;
  stamp timestamptz;
  rejection constant jsonb := '{"decision":"reject","message":"Invalid login credentials","should_logout_user":false}';
begin
  select * into rule from public.identity_password_risk_policy where singleton;
  if not found then return '{"decision":"continue"}'; end if;
  if event->>'user_id' is null or event->>'user_id' !~ '^[0-9a-fA-F-]{36}$'
    or jsonb_typeof(event->'valid') is distinct from 'boolean' then return rejection; end if;
  begin
    account_id := (event->>'user_id')::uuid;
  exception when invalid_text_representation then
    return rejection;
  end;

  loop
    -- A valid password on an untouched account needs no risk state.
    if not (event->>'valid')::boolean then
      insert into public.identity_password_risk_state(user_id, window_until)
        values(account_id, '-infinity') on conflict do nothing;
    end if;
    select * into state from public.identity_password_risk_state
      where user_id=account_id for update;
    exit when found;
    if (event->>'valid')::boolean then return '{"decision":"continue"}'; end if;
  end loop;

  stamp := clock_timestamp();
  if rule.lockout_after is not null and state.locked_until>stamp then return rejection; end if;
  if (event->>'valid')::boolean then return '{"decision":"continue"}'; end if;

  if state.window_until<=stamp or state.locked_until is not null then
    state.failures := 0;
    state.window_until := stamp + make_interval(secs => rule.failure_window_seconds);
  end if;
  state.failures := least(state.failures+1,100);
  update public.identity_password_risk_state
    set failures=state.failures, window_until=state.window_until,
      locked_until=case when state.failures>=rule.lockout_after
        then stamp+make_interval(secs => rule.lockout_seconds) end
    where user_id=account_id;
  -- The provider supplies its normal generic error for invalid proof.
  return '{"decision":"continue"}';
end;
$fn$;
revoke all on function public.identity_password_verification_attempt(jsonb)
  from public, anon, authenticated, service_role, supabase_auth_admin;
grant execute on function public.identity_password_verification_attempt(jsonb) to supabase_auth_admin;

create function public.identity_observe_password_risk_session()
returns trigger language plpgsql security definer set search_path = '' set lock_timeout = '1s'
as $fn$
declare
  rule public.identity_password_risk_policy%rowtype;
  state public.identity_password_risk_state%rowtype;
  stamp timestamptz;
begin
  select * into rule from public.identity_password_risk_policy where singleton;
  if not found then return new; end if;
  select * into state from public.identity_password_risk_state where user_id=new.user_id for update;
  if not found then return new; end if;
  stamp := clock_timestamp();
  if rule.alert_after is not null and state.window_until>stamp and state.failures>=rule.alert_after then
    insert into public.identity_audit_log(user_id, action)
      values(new.user_id, 'account_session_after_password_failures');
  end if;
  -- An alternate sign-in can still succeed; it never removes a live lock.
  if rule.lockout_after is null or state.locked_until is null or state.locked_until<=stamp then
    delete from public.identity_password_risk_state where user_id=new.user_id;
  elsif state.window_until>stamp then
    update public.identity_password_risk_state set window_until=stamp where user_id=new.user_id;
  end if;
  return new;
end;
$fn$;
revoke all on function public.identity_observe_password_risk_session()
  from public, anon, authenticated, service_role, supabase_auth_admin;
create trigger identity_observe_password_risk_session after insert on auth.sessions
  for each row execute function public.identity_observe_password_risk_session();

create function public.identity_purge_expired_password_risk(p_limit integer)
returns integer language plpgsql security invoker set search_path = '' set lock_timeout='2s'
as $fn$
declare
  removed integer;
begin
  if p_limit is null or p_limit not between 1 and 1000 then
    raise exception using errcode='22023', message='Invalid password risk purge batch size';
  end if;
  with expired as (
    select user_id from public.identity_password_risk_state
    where window_until<=statement_timestamp() and (locked_until is null or locked_until<=statement_timestamp())
    order by window_until,user_id limit p_limit for update skip locked
  )
  delete from public.identity_password_risk_state s using expired e where s.user_id=e.user_id;
  get diagnostics removed=row_count;
  return removed;
end;
$fn$;
revoke all on function public.identity_purge_expired_password_risk(integer)
  from public, anon, authenticated, service_role, supabase_auth_admin;

commit;
