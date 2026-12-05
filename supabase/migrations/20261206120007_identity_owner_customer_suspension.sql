begin;

-- Only suspensions created by this workflow may be removed by it.
create table public.identity_customer_suspensions (
  customer_id uuid primary key references auth.users(id) on delete cascade,
  suspension_id uuid not null unique,
  provider_until timestamptz not null,
  created_at timestamptz not null default statement_timestamp()
);
alter table public.identity_customer_suspensions enable row level security;
revoke all on public.identity_customer_suspensions
  from public, anon, authenticated, service_role, supabase_auth_admin;

-- Serialize provider session creation with the account transition. Supabase
-- still issues every session; this gate can only deny creation during a hold.
create function public.identity_customer_suspension_session_gate()
returns trigger language plpgsql security definer set search_path = ''
as $gate$
begin
  perform 1 from auth.users where id=new.user_id for key share;
  if exists(select 1 from public.identity_customer_suspensions h where h.customer_id=new.user_id) then
    raise exception using errcode='42501', message='Account authentication is unavailable';
  end if;
  return new;
end
$gate$;
revoke all on function public.identity_customer_suspension_session_gate()
 from public, anon, authenticated, service_role, supabase_auth_admin;
create trigger identity_customer_suspension_session_gate
before insert on auth.sessions for each row
execute function public.identity_customer_suspension_session_gate();

-- The caller must already have verified fresh owner TOTP. This transaction
-- binds the actor to the active first-party AAL2 session and exact customer.
create function public.identity_owner_customer_suspension(
 p_actor uuid, p_session uuid, p_customer uuid, p_action text, p_suspension_id uuid
)
returns jsonb language plpgsql security definer set search_path = '' set lock_timeout = '3s'
as $operation$
declare
  current_ban timestamptz;
  hold public.identity_customer_suspensions%rowtype;
  suspension_horizon constant timestamptz := '9999-12-31 00:00:00+00';
  result jsonb;
  event_action text;
begin
  if p_actor is null or p_session is null or p_customer is null or p_actor=p_customer
    or p_action is null or p_action not in ('inspect','suspend','restore')
    or ((p_action='restore') <> (p_suspension_id is not null)) then return null; end if;

  lock table public.identity_global_roles in share mode;
  if not exists(select 1 from public.identity_global_roles g where g.user_id=p_actor and g.role='owner')
    or exists(select 1 from public.identity_global_roles g where g.user_id=p_customer)
    then return null; end if;

  perform 1 from auth.sessions s where s.id=p_session and s.user_id=p_actor and s.oauth_client_id is null
    and s.aal::text='aal2' and (s.not_after is null or s.not_after>clock_timestamp()) for update;
  if not found or not public.identity_session_active(p_actor,p_session) then return null; end if;

  if p_action='suspend' then
    -- Do not remove an active organisation owner through a customer workflow.
    lock table public.identity_memberships in share mode;
    if exists(select 1 from public.identity_memberships m
      where m.user_id=p_customer and m.role='owner' and m.status='active') then return null; end if;
  end if;
  select u.banned_until into current_ban from auth.users u where u.id=p_customer
    and u.deleted_at is null and u.email_confirmed_at is not null and not u.is_sso_user for update;
  if not found then return null; end if;
  select h.* into hold from public.identity_customer_suspensions h where h.customer_id=p_customer;

  if p_action='inspect' then
    if hold.customer_id is not null and current_ban is not distinct from hold.provider_until then
      result := jsonb_build_object('state','suspended','suspension_id',hold.suspension_id);
    elsif hold.customer_id is not null or current_ban>clock_timestamp() then
      result := jsonb_build_object('state','restricted_by_provider_or_conflict');
    else
      result := jsonb_build_object('state','not_suspended_by_workflow');
    end if;
    event_action := 'customer_suspension_inspected';
  elsif p_action='suspend' then
    if hold.customer_id is not null or current_ban>clock_timestamp() then return null; end if;
    insert into public.identity_customer_suspensions(customer_id,suspension_id,provider_until)
      values(p_customer,gen_random_uuid(),suspension_horizon) returning * into hold;
    update auth.users set banned_until=hold.provider_until where id=p_customer;
    delete from auth.sessions where user_id=p_customer;
    result := jsonb_build_object('state','suspended','suspension_id',hold.suspension_id);
    event_action := 'customer_suspended';
  else
    if hold.customer_id is null or hold.suspension_id<>p_suspension_id
      or current_ban is distinct from hold.provider_until then return null; end if;
    -- Even an unexpected session record must not survive restoration.
    delete from auth.sessions where user_id=p_customer;
    update auth.users set banned_until=null where id=p_customer;
    delete from public.identity_customer_suspensions where customer_id=p_customer;
    result := jsonb_build_object('state','restored');
    event_action := 'customer_reactivated';
  end if;
  insert into public.identity_audit_log(user_id,action,subject_user_id)
    values(p_actor,event_action,p_customer);
  return result;
end
$operation$;
revoke all on function public.identity_owner_customer_suspension(uuid,uuid,uuid,text,uuid)
 from public, anon, authenticated, service_role, supabase_auth_admin;
grant execute on function public.identity_owner_customer_suspension(uuid,uuid,uuid,text,uuid) to service_role;

commit;
