begin;

alter table public.identity_signup_waitlist
  add column reviewed_at timestamptz,
  add column reviewed_by uuid,
  add column decision text check (decision in ('approved','declined')),
  add constraint identity_waitlist_review_fields
    check ((reviewed_at is null and reviewed_by is null and decision is null)
      or (reviewed_at is not null and reviewed_by is not null and decision is not null));

-- A deliberate resubmission after expiry is a new request. An older
-- owner screen must not be able to decide it by the old opaque ID.
create function public.identity_reset_waitlist_review_on_rejoin()
returns trigger language plpgsql security invoker set search_path=''
as $reset$
begin
  if new.requested_at is distinct from old.requested_at then
    new.request_id := gen_random_uuid();
    new.reviewed_at := null;
    new.reviewed_by := null;
    new.decision := null;
  end if;
  return new;
end
$reset$;
revoke all on function public.identity_reset_waitlist_review_on_rejoin()
  from public,anon,authenticated,service_role,supabase_auth_admin;
create trigger identity_reset_waitlist_review_on_rejoin
before update on public.identity_signup_waitlist
for each row execute function public.identity_reset_waitlist_review_on_rejoin();

-- Backend must verify fresh TOTP before passing the authenticated principal.
-- Approval only creates a 24-hour preapproval for attempting signup.
create function public.identity_owner_decide_signup_waitlist(
  p_actor uuid,p_session uuid,p_request uuid,p_decision text
)
returns text language plpgsql security definer set search_path='' set lock_timeout='3s'
as $decide$
declare
  item public.identity_signup_waitlist%rowtype;
  reviewed_at_now timestamptz := statement_timestamp();
  address_domain text;
begin
  if p_actor is null or p_session is null or p_request is null
      or p_decision is null or p_decision not in ('approve','decline') then return null; end if;

  lock table public.identity_global_roles in share mode;
  if not exists(select 1 from public.identity_global_roles g where g.user_id=p_actor and g.role='owner')
    then return null; end if;
  perform 1 from auth.sessions s
    where s.id=p_session and s.user_id=p_actor and s.oauth_client_id is null
      and s.aal::text='aal2' and (s.not_after is null or s.not_after>clock_timestamp())
    for update;
  if not found or not public.identity_session_active(p_actor,p_session)
    or not exists(select 1 from public.identity_signup_waitlist_policy p where p.singleton and p.enabled)
    or not exists(select 1 from public.identity_signup_admission_policy p where p.singleton and p.required)
    then return null; end if;

  select * into item from public.identity_signup_waitlist w
    where w.request_id=p_request and w.expires_at>clock_timestamp()
      and w.decision is null
    for update;
  if not found then return null; end if;

  if p_decision='approve' then
    address_domain := lower(split_part(item.email,'@',2) collate "C");
    if exists(select 1 from public.identity_signup_domains d where d.domain=address_domain and d.policy='deny')
      or (exists(select 1 from public.identity_signup_domains d where d.policy='allow')
          and not exists(select 1 from public.identity_signup_domains d where d.domain=address_domain and d.policy='allow'))
      then return null; end if;
    insert into public.identity_signup_admissions(email_sha256,starts_at,expires_at)
      values(encode(sha256(convert_to(item.email,'UTF8')),'hex'),reviewed_at_now,
        reviewed_at_now+interval '24 hours')
    on conflict(email_sha256) do update set starts_at=excluded.starts_at,expires_at=excluded.expires_at
      where identity_signup_admissions.expires_at<=reviewed_at_now;
    -- Do not extend or replace an independently established active/future approval.
    if not found then return null; end if;
  end if;

  update public.identity_signup_waitlist set
    decision=case when p_decision='approve' then 'approved' else 'declined' end,
    reviewed_by=p_actor,reviewed_at=reviewed_at_now
    where request_id=p_request;
  insert into public.identity_audit_log(user_id,action)
    values (p_actor,case when p_decision='approve' then 'signup_waitlist_approved' else 'signup_waitlist_declined' end);
  return case when p_decision='approve' then 'approved' else 'declined' end;
end
$decide$;

revoke all on function public.identity_owner_decide_signup_waitlist(uuid,uuid,uuid,text)
 from public,anon,authenticated,service_role,supabase_auth_admin;
grant execute on function public.identity_owner_decide_signup_waitlist(uuid,uuid,uuid,text) to service_role;

-- Reviewed entries are no longer pending. Keep the same bounded page contract.
create or replace function public.identity_owner_signup_waitlist_page(
  p_actor uuid, p_session uuid, p_after_time timestamptz,
  p_after_id uuid, p_limit integer
)
returns table (request_id uuid, email text, requested_at timestamptz, expires_at timestamptz)
language plpgsql security definer set search_path = '' set lock_timeout = '3s'
as $page$
begin
  if p_actor is null or p_session is null or p_limit is null or p_limit not between 1 and 25
      or ((p_after_time is null) <> (p_after_id is null)) then
    return;
  end if;

  lock table public.identity_global_roles in share mode;
  if not exists(select 1 from public.identity_global_roles g where g.user_id=p_actor and g.role='owner')
    then return; end if;
  perform 1 from auth.sessions s
    where s.id=p_session and s.user_id=p_actor and s.oauth_client_id is null
      and s.aal::text='aal2' and (s.not_after is null or s.not_after > clock_timestamp())
    for update;
  if not found or not public.identity_session_active(p_actor,p_session)
    or not exists(select 1 from public.identity_signup_waitlist_policy p where p.singleton and p.enabled)
    or not exists(select 1 from public.identity_signup_admission_policy p where p.singleton and p.required)
    then return; end if;

  -- No contact data in the audit event. Audit failure withholds the page.
  insert into public.identity_audit_log(user_id,action) values (p_actor,'signup_waitlist_page_viewed');
  return query select w.request_id,w.email,w.requested_at,w.expires_at
    from public.identity_signup_waitlist w
    where w.expires_at>statement_timestamp() and w.decision is null
      and (p_after_time is null or (w.requested_at,w.request_id)>(p_after_time,p_after_id))
    order by w.requested_at,w.request_id
    limit p_limit;
end
$page$;

commit;
