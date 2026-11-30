-- Public OAuth clients managed by Identity through Supabase Auth's admin API.
alter table public.identity_developer_clients
  add column oauth_state text not null default 'unmanaged',
  add column oauth_issuer text,
  add column oauth_client_id uuid,
  add constraint identity_managed_oauth_shape check (
    (oauth_state = 'unmanaged' and oauth_issuer is null and oauth_client_id is null)
    or (client_type = 'public' and oauth_issuer is not null and (
      (oauth_state = 'provisioning' and oauth_client_id is null and revoked_at is null)
      or (oauth_state in ('active', 'revoking') and oauth_client_id is not null and revoked_at is null)
      or (oauth_state = 'revoked' and oauth_client_id is not null and revoked_at is not null)
    ))
  ),
  add constraint identity_managed_oauth_provider_unique unique (oauth_issuer, oauth_client_id);

create function public.identity_protect_managed_oauth_deletion()
returns trigger language plpgsql security invoker set search_path = '' as $fn$
begin
  if old.oauth_state not in ('unmanaged', 'revoked') then
    raise exception 'Revoke the provider OAuth client before deleting its registry entry';
  end if;
  return old;
end;
$fn$;
create trigger identity_protect_managed_oauth_deletion
before delete on public.identity_developer_clients
for each row execute function public.identity_protect_managed_oauth_deletion();

create function public.identity_advance_managed_oauth(
  p_org uuid, p_registry uuid, p_issuer text, p_action text, p_client uuid default null
)
returns jsonb language plpgsql security invoker set search_path = '' as $fn$
declare entry public.identity_developer_clients%rowtype;
begin
  select * into entry from public.identity_developer_clients
   where organisation_id = p_org and id = p_registry and client_type = 'public'
   for update;
  if not found then return null; end if;
  if p_action = 'provision' and entry.oauth_state = 'unmanaged' and entry.revoked_at is null then
    update public.identity_developer_clients set oauth_state = 'provisioning', oauth_issuer = p_issuer
      where id = p_registry returning * into entry;
  elsif p_action = 'bind' and entry.oauth_state = 'provisioning'
      and entry.oauth_issuer = p_issuer and p_client is not null then
    update public.identity_developer_clients set oauth_state = 'active', oauth_client_id = p_client
      where id = p_registry returning * into entry;
  elsif p_action = 'revoke' and entry.oauth_state = 'active' and entry.oauth_issuer = p_issuer then
    update public.identity_developer_clients set oauth_state = 'revoking'
      where id = p_registry returning * into entry;
  elsif p_action = 'finish_revoke' and entry.oauth_state = 'revoking'
      and entry.oauth_issuer = p_issuer and entry.oauth_client_id = p_client then
    update public.identity_developer_clients set oauth_state = 'revoked', revoked_at = now()
      where id = p_registry returning * into entry;
  else
    return null;
  end if;
  insert into public.identity_audit_log(action) values ('developer_oauth_' || p_action);
  return to_jsonb(entry);
end;
$fn$;
revoke all on function public.identity_advance_managed_oauth(uuid, uuid, text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.identity_advance_managed_oauth(uuid, uuid, text, text, uuid) to service_role;

create or replace function public.identity_revoke_client(p_actor uuid,p_org uuid,p_client uuid)
returns boolean language plpgsql security invoker set search_path='' as $fn$
begin
 perform 1 from public.identity_organisations where id=p_org for update;
 if not found then return false; end if;
 if not exists(select 1 from public.identity_memberships where organisation_id=p_org and user_id=p_actor and status='active' and role in ('owner','admin')) then return false; end if;
 update public.identity_developer_clients set revoked_at=now()
  where organisation_id=p_org and id=p_client and revoked_at is null and oauth_state='unmanaged';
 if not found then return false; end if;
 insert into public.identity_audit_log(user_id,action) values(p_actor,'developer_client_revoked');
 return true;
end;
$fn$;
