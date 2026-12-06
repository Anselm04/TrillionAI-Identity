-- Expose the existing organisation detail and role from one scoped snapshot.
begin;

create or replace function public.identity_organisation_detail(
  p_actor uuid, p_current uuid, p_organisation uuid
) returns jsonb
language sql stable security definer set search_path = ''
as $detail$
  select pg_catalog.jsonb_build_object(
    'organisation', pg_catalog.jsonb_build_object('id', o.id, 'name', o.name),
    'role', m.role
  )
  from public.identity_memberships m
  join public.identity_organisations o on o.id = m.organisation_id
  join auth.sessions s on s.user_id = m.user_id and s.id = p_current
  where m.user_id = p_actor
    and m.organisation_id = p_organisation
    and m.status = 'active'
    and m.role in ('owner','admin','staff','customer')
    and (s.not_after is null or s.not_after > pg_catalog.now())
$detail$;

revoke all on function public.identity_organisation_detail(uuid,uuid,uuid)
from public, anon, authenticated;
grant execute on function public.identity_organisation_detail(uuid,uuid,uuid)
to service_role;

commit;
