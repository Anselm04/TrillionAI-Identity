-- Recheck the exact claimed session in the same read as the existing
-- role-scoped membership or invitation page. Do not change old role rules.
begin;

create or replace function public.identity_private_organisation_page(
  p_actor uuid, p_current uuid, p_org uuid, p_after uuid, p_kind text
) returns jsonb
language sql stable security definer set search_path = ''
as $page$
  select case
    when not exists (
      select 1 from auth.sessions s
      where s.id = p_current and s.user_id = p_actor
        and (s.not_after is null or s.not_after > pg_catalog.now())
    ) then pg_catalog.jsonb_build_object('denied',true)
    when p_kind = 'members' then public.identity_list_members(p_actor,p_org,p_after)
    when p_kind = 'invitations' then public.identity_list_invitations(p_actor,p_org,p_after)
    else null::jsonb
  end
$page$;

revoke all on function public.identity_private_organisation_page(uuid,uuid,uuid,uuid,text)
from public, anon, authenticated;
grant execute on function public.identity_private_organisation_page(uuid,uuid,uuid,uuid,text)
to service_role;

commit;
