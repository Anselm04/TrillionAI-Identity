begin;
-- Only the independently authorized database operator can configure responses.
-- No policy row means evidence-only. No automatic deletion or suspension.
create table public.identity_breach_response_policy (
  source text primary key references public.identity_credential_breach_sources(source),
  mode text not null default 'review' check (mode in ('review','revoke_customer_sessions'))
);
alter table public.identity_breach_response_policy enable row level security;
revoke all on public.identity_breach_response_policy from public,anon,authenticated,service_role,supabase_auth_admin;

create function public.identity_handle_breach_response()
returns trigger language plpgsql security invoker set search_path='' set lock_timeout='2s'
as $fn$
declare
  response_mode text;
begin
  select mode into response_mode from public.identity_breach_response_policy
    where source=new.source for share;
  if not found then return new; end if;
  -- Preserve privileged accounts regardless of source policy.
  lock table public.identity_global_roles in share mode;
  if response_mode='revoke_customer_sessions' and not exists(
    select 1 from public.identity_global_roles where user_id=new.user_id
  ) then
    perform 1 from auth.users where id=new.user_id and deleted_at is null for update;
    if not found then raise exception 'Breach subject unavailable'; end if;
    delete from auth.sessions where user_id=new.user_id;
    insert into public.identity_audit_log(user_id,action)
      values(new.user_id,'credential_breach_customer_sessions_revoked');
  else
    insert into public.identity_audit_log(user_id,action)
      values(new.user_id,'credential_breach_review_required');
  end if;
  return new;
end;
$fn$;
revoke all on function public.identity_handle_breach_response()
from public,anon,authenticated,service_role,supabase_auth_admin;
create trigger identity_breach_response_after_insert
after insert on public.identity_credential_breach_evidence
for each row execute function public.identity_handle_breach_response();
commit;
