begin;
create table public.identity_admin_erasure_freezes (
 subject_id uuid primary key references auth.users(id) on delete restrict,
 operation_id uuid not null unique references public.identity_admin_erasure_approvals(operation_id),
 created_at timestamptz not null default clock_timestamp()
);
alter table public.identity_admin_erasure_freezes enable row level security;
revoke all on public.identity_admin_erasure_freezes from public,anon,authenticated,service_role,supabase_auth_admin;
create function public.identity_start_admin_erasure_freeze(p_operation uuid,p_subject uuid)
returns boolean language plpgsql security invoker set search_path='' set lock_timeout='3s' as $fn$
begin
 lock table public.identity_global_roles in share mode;
 lock table public.identity_memberships in share mode;
 perform 1 from auth.users where id=p_subject and deleted_at is null for update;
 if not found then return false; end if;
 if exists(select 1 from public.identity_global_roles where user_id=p_subject)
 or exists(select 1 from public.identity_memberships where user_id=p_subject and role in ('owner','admin') and status='active')
 then return false; end if;
 insert into public.identity_admin_erasure_freezes(subject_id,operation_id)
 select p_subject,p_operation from public.identity_admin_erasure_approvals a
 where a.operation_id=p_operation and a.subject_id=p_subject and a.consumed_at is not null
 and a.revoked_at is null and a.expires_at>clock_timestamp()
 and exists(select 1 from public.identity_global_roles g where g.user_id=a.requester_id and g.role='owner')
 on conflict do nothing;
 if not found then return false; end if;
 insert into public.identity_audit_log(subject_user_id,action) values(p_subject,'admin_erasure_freeze_started');
 return true;
end;
$fn$;
revoke all on function public.identity_start_admin_erasure_freeze(uuid,uuid) from public,anon,authenticated,service_role,supabase_auth_admin;
-- Use the same subject row lock for both freeze creation and local allocations.
create function public.identity_guard_erasure_asset_grant()
returns trigger language plpgsql security definer set search_path='' set lock_timeout='3s' as $fn$
begin
 perform 1 from auth.users where id=new.user_id for update;
 if not found or exists(select 1 from public.identity_admin_erasure_freezes where subject_id=new.user_id)
 then raise exception 'account allocation frozen' using errcode='42501'; end if;
 return new;
end;
$fn$;
revoke all on function public.identity_guard_erasure_asset_grant() from public,anon,authenticated,service_role,supabase_auth_admin;
create trigger identity_erasure_freeze_product before insert or update on public.identity_product_erasure_dependencies
for each row execute function public.identity_guard_erasure_asset_grant();
create trigger identity_erasure_freeze_billing before insert or update on public.identity_stripe_customers
for each row execute function public.identity_guard_erasure_asset_grant();
create trigger identity_erasure_freeze_membership before insert or update on public.identity_memberships
for each row execute function public.identity_guard_erasure_asset_grant();
commit;
