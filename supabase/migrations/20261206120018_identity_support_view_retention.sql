begin;

create index identity_support_views_expiry
  on public.identity_customer_support_views (expires_at, grant_id);

-- Manual operator housekeeping only. Access already fails on expiry;
-- the runtime cannot use this function and no job is installed.
create function public.identity_purge_expired_support_views(p_limit integer default 100)
returns integer language plpgsql security invoker set search_path='' set lock_timeout='2s'
as $purge$
declare
  removed integer;
begin
  if p_limit is null or p_limit not between 1 and 250 then
    raise exception using errcode='22023', message='Invalid support view purge batch size';
  end if;
  with expired as (
    select g.grant_id from public.identity_customer_support_views g
    where g.expires_at<=statement_timestamp()
    order by g.expires_at,g.grant_id limit p_limit for update skip locked
  )
  delete from public.identity_customer_support_views g using expired e
    where g.grant_id=e.grant_id;
  get diagnostics removed = row_count;
  return removed;
end;
$purge$;

revoke all on function public.identity_purge_expired_support_views(integer)
  from public,anon,authenticated,service_role,supabase_auth_admin;

commit;
