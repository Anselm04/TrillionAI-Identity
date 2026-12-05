begin;

create table public.identity_customer_support_views (
  customer_id uuid primary key references auth.users(id) on delete cascade,
  customer_session uuid not null references auth.sessions(id) on delete cascade,
  grant_id uuid not null unique default pg_catalog.gen_random_uuid(),
  created_at timestamptz not null,
  expires_at timestamptz not null check (expires_at>created_at)
);
alter table public.identity_customer_support_views enable row level security;
revoke all on public.identity_customer_support_views
  from public,anon,authenticated,service_role,supabase_auth_admin;

-- The request caller must explicitly consent. Only ordinary, verified,
-- active first-party accounts may create a short-lived support view.
create function public.identity_open_customer_support_view(p_customer uuid,p_session uuid)
returns jsonb language plpgsql security definer set search_path='' set lock_timeout='3s'
as $open$
declare
  result public.identity_customer_support_views%rowtype;
  at_time timestamptz := pg_catalog.clock_timestamp();
begin
  perform 1 from auth.sessions s where s.id=p_session and s.user_id=p_customer
    and s.oauth_client_id is null for share;
  if not found or not public.identity_session_active(p_customer,p_session) then return null; end if;
  if not exists (select from auth.users u where u.id=p_customer and u.deleted_at is null
      and u.email_confirmed_at is not null and u.is_anonymous=false
      and (u.banned_until is null or u.banned_until<=at_time))
    or exists (select from public.identity_global_roles g where g.user_id=p_customer) then return null; end if;

  insert into public.identity_customer_support_views as previous
    (customer_id,customer_session,created_at,expires_at)
    values(p_customer,p_session,at_time,at_time+interval '10 minutes')
    on conflict (customer_id) do update set
      customer_session=excluded.customer_session,grant_id=excluded.grant_id,
      created_at=excluded.created_at,expires_at=excluded.expires_at
    where previous.expires_at<=at_time or previous.customer_session<>p_session
    returning * into result;
  if found then
    insert into public.identity_audit_log(user_id,action)
      values(p_customer,'support_view_opened');
  else
    select g.* into result from public.identity_customer_support_views g
      where g.customer_id=p_customer and g.customer_session=p_session and g.expires_at>at_time;
  end if;
  if result.grant_id is null then return null; end if;
  return pg_catalog.jsonb_build_object('grant_id',result.grant_id,'expires_at',result.expires_at);
end;
$open$;

create function public.identity_revoke_customer_support_view(p_customer uuid,p_session uuid)
returns boolean language plpgsql security definer set search_path='' set lock_timeout='3s'
as $revoke$
begin
  if not public.identity_session_active(p_customer,p_session) then return false; end if;
  delete from public.identity_customer_support_views g where g.customer_id=p_customer;
  if found then
    insert into public.identity_audit_log(user_id,action)
      values(p_customer,'support_view_revoked');
  end if;
  return true;
end;
$revoke$;

-- The grant is a lookup handle, never an authentication token, and
-- yields only these fixed booleans. Ownership and first-party AAL2 are
-- rechecked here; API entry also checks fresh verified TOTP.
create function public.identity_read_customer_support_view(p_owner uuid,p_session uuid,p_grant uuid)
returns jsonb language plpgsql security definer set search_path='' set lock_timeout='3s'
as $read$
declare
  grant_row public.identity_customer_support_views%rowtype;
  result jsonb;
begin
  perform 1 from public.identity_global_roles g where g.user_id=p_owner and g.role='owner' for share;
  if not found then return null; end if;
  perform 1 from auth.sessions s where s.id=p_session and s.user_id=p_owner
    and s.oauth_client_id is null and s.aal::text='aal2' for share;
  if not found or not public.identity_session_active(p_owner,p_session) then return null; end if;

  select g.* into grant_row from public.identity_customer_support_views g
    where g.grant_id=p_grant and g.expires_at>pg_catalog.clock_timestamp() for share;
  if not found or not public.identity_session_active(grant_row.customer_id,grant_row.customer_session)
     or exists (select from public.identity_global_roles g where g.user_id=grant_row.customer_id) then
    return null;
  end if;
  select pg_catalog.jsonb_build_object(
    'email_verified',true,
    'authenticator_configured',exists(select from auth.mfa_factors f where f.user_id=u.id and f.status::text='verified' and f.factor_type::text='totp')
  ) into result from auth.users u where u.id=grant_row.customer_id and u.deleted_at is null
    and u.email_confirmed_at is not null and u.is_anonymous=false
    and (u.banned_until is null or u.banned_until<=pg_catalog.clock_timestamp());
  if not found then return null; end if;
  insert into public.identity_audit_log(user_id,action,subject_user_id)
    values(p_owner,'support_view_read',grant_row.customer_id);
  return result;
end;
$read$;

revoke all on function public.identity_open_customer_support_view(uuid,uuid),
  public.identity_revoke_customer_support_view(uuid,uuid),
  public.identity_read_customer_support_view(uuid,uuid,uuid)
  from public,anon,authenticated,service_role,supabase_auth_admin;
grant execute on function public.identity_open_customer_support_view(uuid,uuid),
  public.identity_revoke_customer_support_view(uuid,uuid),
  public.identity_read_customer_support_view(uuid,uuid,uuid) to service_role;

commit;
