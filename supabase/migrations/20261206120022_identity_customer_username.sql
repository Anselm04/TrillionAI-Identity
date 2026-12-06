begin;

-- An optional alias for the existing provider password credential.
create table public.identity_customer_usernames (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text collate "C" not null unique
    check (username ~ '^[a-z][a-z0-9_]{2,31}$')
);
alter table public.identity_customer_usernames enable row level security;
revoke all on public.identity_customer_usernames
  from public, anon, authenticated, service_role, supabase_auth_admin;

create function public.identity_claim_customer_username(p_user uuid, p_session uuid, p_username text)
returns boolean language plpgsql security definer set search_path='' set lock_timeout='2s'
as $fn$
declare
  claimed text;
begin
  if p_username is null or p_username collate "C" !~ '^[a-z][a-z0-9_]{2,31}$' then return false; end if;
  lock table public.identity_global_roles in share mode;
  perform 1 from auth.users where id=p_user and email_confirmed_at is not null and not is_sso_user
    and deleted_at is null for update;
  if not found or exists(select 1 from public.identity_global_roles where user_id=p_user)
    or not exists(select 1 from auth.sessions where id=p_session and user_id=p_user and oauth_client_id is null)
    or not public.identity_session_active(p_user,p_session) then return false; end if;

  insert into public.identity_customer_usernames(user_id, username) values(p_user,p_username)
    on conflict do nothing returning username into claimed;
  if claimed is not null then
    insert into public.identity_audit_log(user_id,action) values(p_user,'customer_username_claimed');
    return true;
  end if;
  return exists(select 1 from public.identity_customer_usernames where user_id=p_user and username=p_username);
end;
$fn$;
create function public.identity_resolve_customer_username(p_username text)
returns jsonb language sql stable security definer set search_path=''
as $fn$
  select jsonb_build_object('user_id',u.id,'email',u.email)
  from public.identity_customer_usernames a
  join auth.users u on u.id=a.user_id
  where a.username=p_username and u.email_confirmed_at is not null and not u.is_sso_user
    and u.deleted_at is null
    and not exists(select 1 from public.identity_global_roles g where g.user_id=u.id)
$fn$;

revoke all on function public.identity_claim_customer_username(uuid,uuid,text),
  public.identity_resolve_customer_username(text)
  from public,anon,authenticated,service_role,supabase_auth_admin;
grant execute on function public.identity_claim_customer_username(uuid,uuid,text),
  public.identity_resolve_customer_username(text) to service_role;

commit;
