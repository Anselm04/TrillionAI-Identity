begin;
do $test$
declare
  customer constant uuid := '689b6284-37f6-4fc3-85d8-378c81c176a4';
  contact constant uuid := '28a79c3e-d540-4e9a-85e7-cb0fd2e68c42';
  account_session uuid := gen_random_uuid();
  contact_session uuid := gen_random_uuid();
  digest text := repeat('a',64);
  ticket text := repeat('b',64);
  request uuid;
begin
  insert into auth.users(id,email) values(customer,'contact-owner@example.invalid'),(contact,'contact-helper@example.invalid');
  insert into auth.sessions(id,user_id) values(account_session,customer),(contact_session,contact);
  request:=public.identity_invite_recovery_contact(customer,account_session,digest,ticket);
  if request is null
    or public.identity_accept_recovery_contact(customer,account_session,digest,ticket) is not null
    or public.identity_accept_recovery_contact(contact,contact_session,repeat('c',64),ticket) is not null
    or public.identity_request_contact_review(contact,contact_session,request) then
    raise exception 'recovery contact bypassed consent or target';
  end if;
  update public.identity_customer_recovery_contacts set expires_at=now()-interval '1 second' where request_id=request;
  if public.identity_accept_recovery_contact(contact,contact_session,digest,ticket) is not null then
    raise exception 'expired invitation was accepted';
  end if;
  update public.identity_customer_recovery_contacts set expires_at=now()+interval '1 minute' where request_id=request;
  if public.identity_accept_recovery_contact(contact,contact_session,digest,ticket) is distinct from request then
    raise exception 'recovery contact could not accept its own scoped invitation';
  end if;
  if public.identity_accept_recovery_contact(contact,contact_session,digest,ticket) is not null
    or public.identity_request_contact_review(customer,account_session,request) then
    raise exception 'replay or self review was accepted';
  end if;
  if not public.identity_request_contact_review(contact,contact_session,request) then
    raise exception 'independent review was not recorded';
  end if;
  if public.identity_request_contact_review(contact,contact_session,request) then
    raise exception 'independent review not recorded once';
  end if;
  if not public.identity_session_active(customer,account_session)
    or not public.identity_remove_recovery_contact(customer,account_session,request) then
    raise exception 'contact review changed authentication or revocation failed';
  end if;
  if public.identity_request_contact_review(contact,contact_session,request) then
    raise exception 'contact review changed authentication or revocation failed';
  end if;
end;
$test$;
rollback;
