begin;

create table public.identity_customer_recovery_contacts (
  request_id uuid primary key default gen_random_uuid(),
  account_id uuid not null unique references auth.users(id) on delete cascade,
  contact_id uuid references auth.users(id) on delete cascade,
  contact_digest text check (contact_digest ~ '^[0-9a-f]{64}$'),
  invitation_digest text unique check (invitation_digest ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  last_review_request_at timestamptz,
  check (account_id<>contact_id),
  check ((contact_id is null)=(invitation_digest is not null)),
  check ((contact_id is null)=(contact_digest is not null))
);
alter table public.identity_customer_recovery_contacts enable row level security;
revoke all on public.identity_customer_recovery_contacts
  from public,anon,authenticated,service_role,supabase_auth_admin;

create function public.identity_invite_recovery_contact(
  p_actor uuid,p_session uuid,p_contact_digest text,p_invitation_digest text
)
returns uuid language plpgsql security definer set search_path='' set lock_timeout='2s'
as $fn$
declare result uuid;
begin
  if p_contact_digest is null or p_invitation_digest is null
     or not public.identity_session_active(p_actor,p_session)
     or exists(select 1 from public.identity_global_roles where user_id=p_actor) then return null; end if;
  insert into public.identity_customer_recovery_contacts(account_id,contact_digest,invitation_digest,expires_at)
    values(p_actor,p_contact_digest,p_invitation_digest,statement_timestamp()+interval '7 days')
    on conflict(account_id) do update
      set request_id=gen_random_uuid(),contact_digest=excluded.contact_digest,
        invitation_digest=excluded.invitation_digest,expires_at=excluded.expires_at
      where identity_customer_recovery_contacts.contact_id is null
        and identity_customer_recovery_contacts.expires_at<=statement_timestamp()
    returning request_id into result;
  if result is not null then
    insert into public.identity_audit_log(user_id,action) values(p_actor,'recovery_contact_invited');
  end if;
  return result;
end;
$fn$;

create function public.identity_accept_recovery_contact(
  p_actor uuid,p_session uuid,p_contact_digest text,p_invitation_digest text
)
returns uuid language plpgsql security definer set search_path='' set lock_timeout='2s'
as $fn$
declare request public.identity_customer_recovery_contacts%rowtype;
begin
  if not public.identity_session_active(p_actor,p_session)
     or exists(select 1 from public.identity_global_roles where user_id=p_actor) then return null; end if;
  update public.identity_customer_recovery_contacts r set contact_id=p_actor,contact_digest=null,invitation_digest=null
    where r.contact_id is null and r.account_id<>p_actor and r.contact_digest=p_contact_digest
      and r.invitation_digest=p_invitation_digest and r.expires_at>statement_timestamp()
      and not exists(select 1 from public.identity_global_roles g where g.user_id=r.account_id)
    returning * into request;
  if not found then return null; end if;
  insert into public.identity_audit_log(user_id,action,subject_user_id)
    values(p_actor,'recovery_contact_accepted',request.account_id);
  return request.request_id;
end;
$fn$;

create function public.identity_request_contact_review(p_actor uuid,p_session uuid,p_request uuid)
returns boolean language plpgsql security definer set search_path='' set lock_timeout='2s'
as $fn$
declare subject uuid;
begin
  if not public.identity_session_active(p_actor,p_session)
     or exists(select 1 from public.identity_global_roles where user_id=p_actor) then return false; end if;
  update public.identity_customer_recovery_contacts r set last_review_request_at=statement_timestamp()
    where r.request_id=p_request and r.contact_id=p_actor
      and (r.last_review_request_at is null or r.last_review_request_at<=statement_timestamp()-interval '24 hours')
      and not exists(select 1 from public.identity_global_roles g where g.user_id=r.account_id)
    returning account_id into subject;
  if not found then return false; end if;
  insert into public.identity_audit_log(user_id,action,subject_user_id)
    values(p_actor,'recovery_contact_review_requested',subject);
  return true;
end;
$fn$;

create function public.identity_remove_recovery_contact(p_actor uuid,p_session uuid,p_request uuid)
returns boolean language plpgsql security definer set search_path='' set lock_timeout='2s'
as $fn$
declare subject uuid;
begin
  if not public.identity_session_active(p_actor,p_session) then return false; end if;
  delete from public.identity_customer_recovery_contacts
    where request_id=p_request and (account_id=p_actor or contact_id=p_actor) returning account_id into subject;
  if not found then return false; end if;
  insert into public.identity_audit_log(user_id,action,subject_user_id)
    values(p_actor,'recovery_contact_removed',subject);
  return true;
end;
$fn$;

revoke all on function public.identity_invite_recovery_contact(uuid,uuid,text,text),
  public.identity_accept_recovery_contact(uuid,uuid,text,text),public.identity_request_contact_review(uuid,uuid,uuid),
  public.identity_remove_recovery_contact(uuid,uuid,uuid)
  from public,anon,authenticated,service_role,supabase_auth_admin;
grant execute on function public.identity_invite_recovery_contact(uuid,uuid,text,text),
  public.identity_accept_recovery_contact(uuid,uuid,text,text),public.identity_request_contact_review(uuid,uuid,uuid),
  public.identity_remove_recovery_contact(uuid,uuid,uuid) to service_role;

commit;
