begin;

delete from public.identity_global_roles where role='owner';
insert into public.identity_signup_waitlist_policy(enabled) values (true);
insert into public.identity_signup_admission_policy(required) values (true);
insert into public.identity_signup_domains(domain,policy) values ('denied.example.test','deny');
insert into auth.users(id,email,email_confirmed_at) values
  ('89900000-0000-4000-8000-000000000001','owner@example.test',now()),
  ('89900000-0000-4000-8000-000000000002','admin@example.test',now());
insert into public.identity_global_roles(user_id,role) values
  ('89900000-0000-4000-8000-000000000001','owner'),
  ('89900000-0000-4000-8000-000000000002','admin');
insert into auth.sessions(id,user_id,aal) values
  ('89a00000-0000-4000-8000-000000000001','89900000-0000-4000-8000-000000000001','aal2'),
  ('89a00000-0000-4000-8000-000000000002','89900000-0000-4000-8000-000000000001','aal1'),
  ('89a00000-0000-4000-8000-000000000003','89900000-0000-4000-8000-000000000002','aal2');
insert into public.identity_signup_waitlist(email,requested_at,expires_at,request_id) values
  ('approve@example.test',now()-interval '1 hour',now()+interval '1 hour','89b00000-0000-4000-8000-000000000001'),
  ('decline@example.test',now()-interval '1 hour',now()+interval '1 hour','89b00000-0000-4000-8000-000000000002'),
  ('request@denied.example.test',now()-interval '1 hour',now()+interval '1 hour','89b00000-0000-4000-8000-000000000003'),
  ('future@example.test',now()-interval '1 hour',now()+interval '1 hour','89b00000-0000-4000-8000-000000000004'),
  ('rejoin@example.test',now()-interval '2 hours',now()-interval '1 hour','89b00000-0000-4000-8000-000000000005');
insert into public.identity_signup_admissions(email_sha256,starts_at,expires_at)
  values (encode(sha256(convert_to('future@example.test','UTF8')),'hex'),
    now()+interval '1 hour',now()+interval '2 hours');

create function public.identity_ci_block_waitlist_decision_audit() returns trigger
language plpgsql as $test$
begin
  if new.action='signup_waitlist_approved' then
    raise exception using errcode='P5011',message='simulated audit failure';
  end if;
  return new;
end
$test$;
create trigger identity_ci_block_waitlist_decision_audit
before insert on public.identity_audit_log
for each row execute function public.identity_ci_block_waitlist_decision_audit();

do $test$
declare
  owner_uid constant uuid := '89900000-0000-4000-8000-000000000001';
  owner_sid constant uuid := '89a00000-0000-4000-8000-000000000001';
  approve_id constant uuid := '89b00000-0000-4000-8000-000000000001';
  decline_id constant uuid := '89b00000-0000-4000-8000-000000000002';
  rejoin_id constant uuid := '89b00000-0000-4000-8000-000000000005';
begin
  if has_function_privilege('authenticated',
    'public.identity_owner_decide_signup_waitlist(uuid,uuid,uuid,text)','execute') then
    raise exception 'untrusted role can decide waitlist';
  end if;
  set local role service_role;
  if public.identity_owner_decide_signup_waitlist(
      '89900000-0000-4000-8000-000000000002','89a00000-0000-4000-8000-000000000003',approve_id,'approve') is not null
    or public.identity_owner_decide_signup_waitlist(owner_uid,'89a00000-0000-4000-8000-000000000002',approve_id,'approve') is not null
    or public.identity_owner_decide_signup_waitlist(owner_uid,owner_sid,'89b00000-0000-4000-8000-000000000003','approve') is not null
    or public.identity_owner_decide_signup_waitlist(owner_uid,owner_sid,'89b00000-0000-4000-8000-000000000004','approve') is not null
    or public.identity_owner_decide_signup_waitlist(owner_uid,owner_sid,rejoin_id,'approve') is not null then
    raise exception 'unauthorized, expired, denied-domain or already governed request was approved';
  end if;
  begin
    perform public.identity_owner_decide_signup_waitlist(owner_uid,owner_sid,approve_id,'approve');
    raise exception 'decision proceeded without mandatory audit';
  exception when sqlstate 'P5011' then null;
  end;
  reset role;
  if (select count(*) from public.identity_signup_admissions) <> 1
    or exists(select 1 from public.identity_signup_waitlist w where w.decision is not null) then
    raise exception 'audit failure did not roll back the admission and review';
  end if;
  drop trigger identity_ci_block_waitlist_decision_audit on public.identity_audit_log;

  set local role service_role;
  if public.identity_owner_decide_signup_waitlist(owner_uid,owner_sid,approve_id,'approve') is distinct from 'approved'
    or public.identity_owner_decide_signup_waitlist(owner_uid,owner_sid,decline_id,'decline') is distinct from 'declined' then
    raise exception 'explicit owner decision was not recorded';
  end if;
  if public.identity_owner_decide_signup_waitlist(owner_uid,owner_sid,approve_id,'approve') is not null then
    raise exception 'approval was repeated';
  end if;
  perform public.identity_request_signup_waitlist('rejoin@example.test');
  if public.identity_owner_decide_signup_waitlist(owner_uid,owner_sid,rejoin_id,'approve') is not null then
    raise exception 'a stale request ID authorized a renewed record';
  end if;
  if exists (select 1 from public.identity_owner_signup_waitlist_page(owner_uid,owner_sid,null,null,25) w
    where w.request_id in (approve_id,decline_id,rejoin_id))
    or not exists (select 1 from public.identity_owner_signup_waitlist_page(owner_uid,owner_sid,null,null,25) w
      where w.email='rejoin@example.test' and w.request_id<>rejoin_id) then
    raise exception 'owner queue shows reviewed or obsolete IDs, or omits the renewed request';
  end if;
  reset role;
  if (select count(*) from public.identity_signup_admissions) <> 2
    or exists(select 1 from auth.users u where u.email='approve@example.test')
    or (select count(*) from public.identity_audit_log l where l.user_id=owner_uid
          and l.action in ('signup_waitlist_approved','signup_waitlist_declined')) <> 2 then
    raise exception 'decision granted more than admission preapproval or audit was not scoped';
  end if;
end
$test$;

rollback;
