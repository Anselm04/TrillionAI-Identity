begin;

create index identity_signup_admissions_expiry
  on public.identity_signup_admissions (expires_at, email_sha256);

-- Technical cleanup only. No job is installed and no runtime role may run it.
create function public.identity_purge_expired_signup_admissions(p_limit integer default 500)
returns integer language plpgsql security invoker
set search_path = '' set lock_timeout = '2s'
as $purge$
declare
  removed integer;
begin
  if p_limit is null or p_limit not between 1 and 5000 then
    raise exception using errcode='22023', message='Invalid admission purge batch size';
  end if;

  with expired as (
    select a.email_sha256 from public.identity_signup_admissions a
    where a.expires_at <= statement_timestamp()
    order by a.expires_at, a.email_sha256
    limit p_limit for update skip locked
  )
  delete from public.identity_signup_admissions a using expired e
    where a.email_sha256=e.email_sha256;
  get diagnostics removed = row_count;
  return removed;
end
$purge$;

revoke all on function public.identity_purge_expired_signup_admissions(integer)
  from public, anon, authenticated, service_role, supabase_auth_admin;

commit;
