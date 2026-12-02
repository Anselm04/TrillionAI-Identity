begin;

create function public.identity_authorize_customer_password_recovery(
  p_actor uuid, p_session uuid, p_subject uuid
)
returns text
language plpgsql security definer set search_path = '' set lock_timeout = '3s'
as $recover$
declare
  verified_email text;
begin
  if p_actor is null or p_session is null or p_subject is null or p_actor = p_subject then
    return null;
  end if;
  lock table public.identity_global_roles in share mode;
  if not exists (
    select 1 from public.identity_global_roles where user_id = p_actor and role = 'owner'
  ) or exists (
    select 1 from public.identity_global_roles where user_id = p_subject
  ) then return null; end if;

  perform 1 from auth.sessions
    where id = p_session and user_id = p_actor
      and (not_after is null or not_after > clock_timestamp())
    for update;
  if not found then return null; end if;

  select email into verified_email from auth.users
    where id = p_subject and email_confirmed_at is not null
      and email <> '' and encrypted_password <> ''
      and not is_sso_user and deleted_at is null
      and (banned_until is null or banned_until <= clock_timestamp())
    for update;
  if not found then return null; end if;

  insert into public.identity_audit_log (user_id, action, subject_user_id)
    values (p_actor, 'customer_password_recovery_authorized', p_subject);
  return verified_email;
end
$recover$;

revoke all on function public.identity_authorize_customer_password_recovery(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.identity_authorize_customer_password_recovery(uuid, uuid, uuid)
  to service_role;

commit;
