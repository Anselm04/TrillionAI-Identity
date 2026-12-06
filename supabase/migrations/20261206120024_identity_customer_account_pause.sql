begin;

alter table public.identity_customer_suspensions add column requested_disposition text
  check (requested_disposition in ('deactivated','soft_deleted'));

create function public.identity_customer_pause_account(p_user uuid,p_session uuid,p_disposition text)
returns boolean language plpgsql security definer set search_path='' set lock_timeout='3s'
as $fn$
declare
  current_ban timestamptz;
  horizon constant timestamptz := '9999-12-31 00:00:00+00';
begin
  if p_user is null or p_session is null or p_disposition is null
     or p_disposition not in ('deactivated','soft_deleted') then return false; end if;
  lock table public.identity_global_roles in share mode;
  lock table public.identity_memberships in share mode;
  if exists(select 1 from public.identity_global_roles g where g.user_id=p_user)
    or exists(select 1 from public.identity_memberships m where m.user_id=p_user
      and m.role='owner' and m.status='active') then return false; end if;
  select u.banned_until into current_ban from auth.users u where u.id=p_user
    and u.email_confirmed_at is not null and u.deleted_at is null and not u.is_sso_user for update;
  if not found or current_ban>clock_timestamp() then return false; end if;
  if not exists(select 1 from auth.sessions s where s.id=p_session and s.user_id=p_user and s.oauth_client_id is null)
     or not public.identity_session_active(p_user,p_session)
     or exists(select 1 from public.identity_customer_suspensions where customer_id=p_user) then return false; end if;

  insert into public.identity_customer_suspensions(customer_id,suspension_id,provider_until,requested_disposition)
    values(p_user,gen_random_uuid(),horizon,p_disposition);
  update auth.users set banned_until=horizon where id=p_user;
  delete from auth.sessions where user_id=p_user;
  insert into public.identity_audit_log(user_id,action,subject_user_id)
    values(p_user,case when p_disposition='deactivated' then 'customer_deactivated_self'
      else 'customer_soft_deleted_self' end,p_user);
  return true;
end;
$fn$;
revoke all on function public.identity_customer_pause_account(uuid,uuid,text)
  from public,anon,authenticated,service_role,supabase_auth_admin;
grant execute on function public.identity_customer_pause_account(uuid,uuid,text) to service_role;

commit;
