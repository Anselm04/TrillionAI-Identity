-- Read only Identity's own recorded API password sign-ins, not raw Auth logs.
-- The display window does not alter retention of the underlying audit ledger.
begin;

create index if not exists identity_audit_password_signins_by_user
on public.identity_audit_log(user_id, created_at desc, id desc)
where action = 'login';

create or replace function public.identity_list_recorded_password_signins(
  p_user uuid, p_current uuid
) returns jsonb
language sql stable security definer set search_path = ''
as $history$
  select case
    when not exists (
      select 1 from auth.sessions s
      where s.user_id = p_user and s.id = p_current
        and (s.not_after is null or s.not_after > now())
    ) then null::jsonb
    else (
      select coalesce(jsonb_agg(
        jsonb_build_object('signed_in_at', recent.created_at)
        order by recent.created_at desc, recent.id desc
      ), '[]'::jsonb)
      from (
        select a.created_at, a.id
        from public.identity_audit_log a
        where a.user_id = p_user
          and a.action = 'login'
          and a.created_at >= now() - interval '30 days'
          and a.created_at <= now()
        order by a.created_at desc, a.id desc
        limit 25
      ) recent
    )
  end
$history$;

revoke all on function public.identity_list_recorded_password_signins(uuid, uuid)
from public, anon, authenticated;

grant execute on function public.identity_list_recorded_password_signins(uuid, uuid)
to service_role;

commit;
