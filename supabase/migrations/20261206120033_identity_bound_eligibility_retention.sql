begin;
-- Separate policy for bound decisions; no implicit retention duration.
create table public.identity_bound_eligibility_retention (
  singleton boolean primary key default true check(singleton),
  keep_after_expiry_seconds integer not null check(keep_after_expiry_seconds between 0 and 315360000),
  paused boolean not null default true
);
alter table public.identity_bound_eligibility_retention enable row level security;
revoke all on public.identity_bound_eligibility_retention from public,anon,authenticated,service_role,supabase_auth_admin;
create table public.identity_eligibility_retention_holds (
  decision_id uuid primary key references public.identity_account_eligibility_decisions(decision_id) on delete restrict
);
alter table public.identity_eligibility_retention_holds enable row level security;
revoke all on public.identity_eligibility_retention_holds from public,anon,authenticated,service_role,supabase_auth_admin;
create index identity_bound_eligibility_expiry on public.identity_account_eligibility_decisions(valid_until,decision_id)
 where account_id is not null;
create function public.identity_apply_bound_eligibility_retention(p_limit integer)
returns integer language plpgsql security invoker set search_path='' set lock_timeout='2s'
as $fn$
declare cutoff timestamptz; removed integer;
begin
  if p_limit is null or p_limit not between 1 and 1000 then
    raise exception using errcode='22023',message='Invalid retention batch size';
  end if;
  select statement_timestamp()-make_interval(secs=>keep_after_expiry_seconds) into cutoff
    from public.identity_bound_eligibility_retention where singleton and not paused for share;
  if not found then return 0; end if;
  lock table public.identity_eligibility_retention_holds in share mode;
  with expired as (
    select d.decision_id from public.identity_account_eligibility_decisions d
    where d.account_id is not null and d.valid_until<=cutoff
      and not exists(select 1 from public.identity_eligibility_retention_holds h where h.decision_id=d.decision_id)
    order by d.valid_until,d.decision_id limit p_limit for update of d skip locked
  )
  delete from public.identity_account_eligibility_decisions d using expired e where d.decision_id=e.decision_id;
  get diagnostics removed=row_count;
  if removed>0 then insert into public.identity_audit_log(action) values('bound_eligibility_retention_applied'); end if;
  return removed;
end;
$fn$;
revoke all on function public.identity_apply_bound_eligibility_retention(integer)
 from public,anon,authenticated,service_role,supabase_auth_admin;
commit;
