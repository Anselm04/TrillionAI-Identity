begin;

-- Exact support lookup only. The API must require fresh verified TOTP
-- before calling this service-only RPC with the authenticated principal.
create function public.identity_owner_lookup_customer(
  p_actor uuid, p_session uuid, p_customer uuid, p_email text
)
returns uuid
language plpgsql security definer set search_path = '' set lock_timeout = '3s'
as $lookup$
declare
  matched uuid[];
  result uuid;
begin
  if p_actor is null or p_session is null or
     ((p_customer is null) = (p_email is null)) or
     (p_email is not null and (
       length(p_email) not between 3 and 254 or p_email <> lower(btrim(p_email))
     )) then return null; end if;

  lock table public.identity_global_roles in share mode;
  if not exists (
    select 1 from public.identity_global_roles where user_id = p_actor and role = 'owner'
  ) then return null; end if;

  perform 1 from auth.sessions
    where id = p_session and user_id = p_actor and oauth_client_id is null
      and aal::text = 'aal2' and (not_after is null or not_after > clock_timestamp())
    for update;
  if not found or not public.identity_session_active(p_actor, p_session) then return null; end if;

  select array_agg(u.id) into matched
  from (
    select a.id
    from auth.users a
    where a.id <> p_actor and a.deleted_at is null
      and not exists (select 1 from public.identity_global_roles g where g.user_id = a.id)
      and ((p_customer is not null and a.id = p_customer) or
        (p_email is not null and a.email = p_email and a.email_confirmed_at is not null and not a.is_sso_user))
    limit 2
  ) u;
  if cardinality(matched) = 1 then result := matched[1]; end if;

  insert into public.identity_audit_log (user_id, action, subject_user_id)
    values (p_actor, case when result is null then 'customer_lookup_not_confirmed' else 'customer_lookup_confirmed' end, result);
  return result;
end
$lookup$;

revoke all on function public.identity_owner_lookup_customer(uuid, uuid, uuid, text)
  from public, anon, authenticated, service_role, supabase_auth_admin;
grant execute on function public.identity_owner_lookup_customer(uuid, uuid, uuid, text) to service_role;

commit;
