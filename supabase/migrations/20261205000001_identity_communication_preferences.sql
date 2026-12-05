begin;

create table public.identity_communication_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  optional_email_updates boolean not null default false
);
alter table public.identity_communication_preferences enable row level security;
revoke all on public.identity_communication_preferences from public, anon, authenticated, service_role;
grant select on public.identity_communication_preferences to service_role;

-- Identity supplies the verified account and session, never client input.
-- Keep the preference and its audit event in one transaction.
create function public.identity_set_communication_preferences(
  p_user uuid, p_session uuid, p_optional_email_updates boolean
)
returns boolean
language plpgsql security definer set search_path = '' set lock_timeout = '3s'
as $prefs$
begin
  if p_user is null or p_session is null or p_optional_email_updates is null then
    return null;
  end if;
  perform 1 from auth.sessions where id = p_session and user_id = p_user
    and (not_after is null or not_after > clock_timestamp()) for key share;
  if not found then return null; end if;

  insert into public.identity_communication_preferences as current_pref (user_id, optional_email_updates)
  values (p_user, p_optional_email_updates)
  on conflict (user_id) do update set optional_email_updates = excluded.optional_email_updates
  where current_pref.optional_email_updates is distinct from excluded.optional_email_updates;
  if found then
    insert into public.identity_audit_log(user_id, action)
    values (p_user, case when p_optional_email_updates
      then 'optional_email_updates_enabled' else 'optional_email_updates_disabled' end);
  end if;
  return p_optional_email_updates;
end
$prefs$;
revoke all on function public.identity_set_communication_preferences(uuid,uuid,boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.identity_set_communication_preferences(uuid,uuid,boolean)
  to service_role;
commit;
