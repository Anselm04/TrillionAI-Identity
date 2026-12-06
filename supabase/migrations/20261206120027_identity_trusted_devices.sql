begin;

create table public.identity_trusted_devices (
  device_id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  public_key text not null check (public_key ~ '^[A-Za-z0-9_-]{43}$'),
  enrolled_at timestamptz not null default statement_timestamp(),
  expires_at timestamptz not null,
  unique(user_id,public_key)
);

create table public.identity_trusted_device_challenges (
  challenge_id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null references auth.sessions(id) on delete cascade,
  device_id uuid references public.identity_trusted_devices(device_id) on delete cascade,
  public_key text not null check (public_key ~ '^[A-Za-z0-9_-]{43}$'),
  expires_at timestamptz not null default (statement_timestamp()+interval '3 minutes')
);
create index identity_trusted_challenges_account on public.identity_trusted_device_challenges(user_id,expires_at);
alter table public.identity_trusted_devices enable row level security;
alter table public.identity_trusted_device_challenges enable row level security;
revoke all on public.identity_trusted_devices,public.identity_trusted_device_challenges
  from public,anon,authenticated,service_role,supabase_auth_admin;

create function public.identity_request_trusted_device(
  p_user uuid,p_session uuid,p_device uuid,p_key text
)
returns uuid language plpgsql security definer set search_path='' set lock_timeout='2s'
as $fn$
declare
  key_value text;
  challenge uuid;
begin
  if (p_device is null)=(p_key is null) then return null; end if;
  perform 1 from auth.users where id=p_user for update;
  if not found or not public.identity_session_active(p_user,p_session)
     or exists(select 1 from public.identity_global_roles where user_id=p_user) then return null; end if;
  if p_device is null then
    if p_key !~ '^[A-Za-z0-9_-]{43}$' then return null; end if;
    key_value := p_key;
  else
    select public_key into key_value from public.identity_trusted_devices
      where user_id=p_user and device_id=p_device and expires_at>statement_timestamp();
    if not found then return null; end if;
  end if;
  delete from public.identity_trusted_device_challenges where user_id=p_user and expires_at<=statement_timestamp();
  if (select count(*) from public.identity_trusted_device_challenges where user_id=p_user)>=10 then return null; end if;
  insert into public.identity_trusted_device_challenges(user_id,session_id,device_id,public_key)
    values(p_user,p_session,p_device,key_value) returning challenge_id into challenge;
  return challenge;
end;
$fn$;

create function public.identity_read_trusted_device_challenge(p_user uuid,p_session uuid,p_challenge uuid)
returns jsonb language sql stable security definer set search_path=''
as $fn$
  select jsonb_build_object('device_id',device_id,'public_key',public_key)
  from public.identity_trusted_device_challenges
  where user_id=p_user and session_id=p_session and challenge_id=p_challenge
    and expires_at>statement_timestamp() and public.identity_session_active(p_user,p_session);
$fn$;

-- The Identity server verifies the signature before calling this RPC.
-- The row cannot authorize an Identity/Auth session or replace MFA.
create function public.identity_complete_trusted_device(
  p_user uuid,p_session uuid,p_challenge uuid,p_lifetime_seconds integer
)
returns uuid language plpgsql security definer set search_path='' set lock_timeout='2s'
as $fn$
declare
  challenge public.identity_trusted_device_challenges%rowtype;
  result uuid;
  action_name text;
begin
  if p_lifetime_seconds is null or p_lifetime_seconds not between 3600 and 7776000 then return null; end if;
  perform 1 from auth.users where id=p_user for update;
  if not found or not public.identity_session_active(p_user,p_session)
     or exists(select 1 from public.identity_global_roles where user_id=p_user) then return null; end if;
  delete from public.identity_trusted_device_challenges
    where user_id=p_user and session_id=p_session and challenge_id=p_challenge and expires_at>statement_timestamp()
    returning * into challenge;
  if not found then return null; end if;

  if challenge.device_id is null then
    delete from public.identity_trusted_devices where user_id=p_user and expires_at<=statement_timestamp();
    if (select count(*) from public.identity_trusted_devices where user_id=p_user)>=16 then return null; end if;
    insert into public.identity_trusted_devices(user_id,public_key,expires_at)
      values(p_user,challenge.public_key,statement_timestamp()+make_interval(secs=>p_lifetime_seconds))
      on conflict do nothing returning device_id into result;
    action_name := 'trusted_device_enrolled';
  else
    select device_id into result from public.identity_trusted_devices
      where user_id=p_user and device_id=challenge.device_id and public_key=challenge.public_key
        and expires_at>statement_timestamp();
    action_name := 'trusted_device_recognized';
  end if;
  if result is not null then insert into public.identity_audit_log(user_id,action) values(p_user,action_name); end if;
  return result;
end;
$fn$;

create function public.identity_list_trusted_devices(p_user uuid,p_session uuid)
returns jsonb language sql stable security definer set search_path=''
as $fn$
  select coalesce(jsonb_agg(jsonb_build_object('device_id',device_id,'expires_at',expires_at) order by enrolled_at,device_id),'[]')
    from public.identity_trusted_devices where user_id=p_user and expires_at>statement_timestamp()
      and public.identity_session_active(p_user,p_session);
$fn$;

create function public.identity_revoke_trusted_device(p_user uuid,p_session uuid,p_device uuid)
returns boolean language plpgsql security definer set search_path='' set lock_timeout='2s'
as $fn$
begin
  perform 1 from auth.users where id=p_user for update;
  if not found or not public.identity_session_active(p_user,p_session) then return false; end if;
  delete from public.identity_trusted_devices where user_id=p_user and device_id=p_device;
  if not found then return false; end if;
  insert into public.identity_audit_log(user_id,action) values(p_user,'trusted_device_revoked');
  return true;
end;
$fn$;

revoke all on function public.identity_request_trusted_device(uuid,uuid,uuid,text),
  public.identity_read_trusted_device_challenge(uuid,uuid,uuid),public.identity_complete_trusted_device(uuid,uuid,uuid,integer),
  public.identity_list_trusted_devices(uuid,uuid),public.identity_revoke_trusted_device(uuid,uuid,uuid)
  from public,anon,authenticated,service_role,supabase_auth_admin;
grant execute on function public.identity_request_trusted_device(uuid,uuid,uuid,text),
  public.identity_read_trusted_device_challenge(uuid,uuid,uuid),public.identity_complete_trusted_device(uuid,uuid,uuid,integer),
  public.identity_list_trusted_devices(uuid,uuid),public.identity_revoke_trusted_device(uuid,uuid,uuid)
  to service_role;

commit;
