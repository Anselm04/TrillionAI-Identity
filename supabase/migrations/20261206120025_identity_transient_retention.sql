begin;

-- Each row is an explicitly approved retention rule. Deployed product data,
-- active eligibility decisions and the independently witnessed audit log
-- remain outside this transient cleanup routine.
create table public.identity_transient_retention_policy (
  dataset text primary key check (dataset in ('signup_waitlist','unbound_eligibility','password_risk')),
  keep_after_expiry_seconds integer not null check(keep_after_expiry_seconds between 0 and 315360000),
  paused boolean not null default false
);
alter table public.identity_transient_retention_policy enable row level security;
revoke all on public.identity_transient_retention_policy
  from public,anon,authenticated,service_role,supabase_auth_admin;
create index identity_unbound_eligibility_expiry
 on public.identity_account_eligibility_decisions(valid_until,decision_id) where account_id is null;

create function public.identity_apply_transient_retention(p_dataset text,p_limit integer)
returns integer language plpgsql security invoker set search_path='' set lock_timeout='2s'
as $fn$
declare
  cutoff timestamptz;
  removed integer;
begin
  if p_limit is null or p_limit not between 1 and 1000 then
    raise exception using errcode='22023', message='Invalid retention batch size';
  end if;
  select statement_timestamp() - make_interval(secs => keep_after_expiry_seconds) into cutoff
    from public.identity_transient_retention_policy where dataset=p_dataset and not paused;
  if not found then return 0; end if;
  case p_dataset
    when 'signup_waitlist' then
      with expired as (
        select email from public.identity_signup_waitlist where expires_at<=cutoff
        order by expires_at,email limit p_limit for update skip locked
      )
      delete from public.identity_signup_waitlist w using expired e where w.email=e.email;
    when 'unbound_eligibility' then
      with expired as (
        select decision_id from public.identity_account_eligibility_decisions
        where account_id is null and valid_until<=cutoff
        order by valid_until,decision_id limit p_limit for update skip locked
      )
      delete from public.identity_account_eligibility_decisions d using expired e where d.decision_id=e.decision_id;
    when 'password_risk' then
      with expired as (
        select user_id from public.identity_password_risk_state
        where window_until<=cutoff and (locked_until is null or locked_until<=cutoff)
        order by window_until,user_id limit p_limit for update skip locked
      )
      delete from public.identity_password_risk_state s using expired e where s.user_id=e.user_id;
    else
      return 0;
  end case;
  get diagnostics removed=row_count;
  return removed;
end;
$fn$;
revoke all on function public.identity_apply_transient_retention(text,integer)
  from public,anon,authenticated,service_role,supabase_auth_admin;

commit;
