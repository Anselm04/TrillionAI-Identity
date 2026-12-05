-- Disposable PostgreSQL only; these are fabricated document digests.
begin;
insert into auth.users(id) values
 ('75200000-0000-4000-8000-000000000001'), ('75200000-0000-4000-8000-000000000002');
insert into auth.sessions(id,user_id,not_after) values
 ('75200000-0000-4000-8001-000000000001','75200000-0000-4000-8000-000000000001',null),
 ('75200000-0000-4000-8001-000000000002','75200000-0000-4000-8000-000000000002',now()-interval '1 day');

do $test$
declare
  person constant uuid := '75200000-0000-4000-8000-000000000001';
  other constant uuid := '75200000-0000-4000-8000-000000000002';
  active_session constant uuid := '75200000-0000-4000-8001-000000000001';
  expired_session constant uuid := '75200000-0000-4000-8001-000000000002';
  v1 constant text := repeat('a',64);
  v2 constant text := repeat('b',64);
  notice constant text := repeat('c',64);
  proc constant text := 'public.identity_record_policy_receipt(uuid,uuid,text,text,text,text)';
  receipt_table constant text := 'public.identity_policy_receipts';
  doc_table constant text := 'public.identity_policy_documents';
  saved timestamptz;
begin
  if has_function_privilege('anon',proc,'execute')
     or has_function_privilege('authenticated',proc,'execute')
     or not has_function_privilege('service_role',proc,'execute')
     or has_table_privilege('authenticated',receipt_table,'select')
     or has_table_privilege('service_role',receipt_table,'insert')
     or has_table_privilege('service_role',receipt_table,'update')
     or has_table_privilege('service_role',doc_table,'insert')
     or has_table_privilege('service_role',doc_table,'update') then
    raise exception 'policy privilege boundary failed';
  end if;
  if exists(select 1 from public.identity_policy_documents)
     or public.identity_record_policy_receipt(person,active_session,'terms','v1',v1,'accept_terms') is not null then
    raise exception 'migration unexpectedly enabled a document';
  end if;
  insert into public.identity_policy_documents values
    ('terms','v1',v1,true),('terms','v2',v2,false),('privacy_notice','v1',notice,true);

  if public.identity_record_policy_receipt(other,active_session,'terms','v1',v1,'accept_terms') is not null
     or public.identity_record_policy_receipt(other,expired_session,'terms','v1',v1,'accept_terms') is not null
     or public.identity_record_policy_receipt(person,active_session,'terms','v1',v2,'accept_terms') is not null
     or public.identity_record_policy_receipt(person,active_session,'terms','v2',v2,'accept_terms') is not null
     or public.identity_record_policy_receipt(person,active_session,'privacy_notice','v1',notice,'accept_terms') is not null
     or exists(select 1 from public.identity_policy_receipts) then
    raise exception 'policy version, subject, digest or action boundary failed';
  end if;
  saved := public.identity_record_policy_receipt(person,active_session,'terms','v1',v1,'accept_terms');
  if saved is null or public.identity_record_policy_receipt(person,active_session,'terms','v1',v1,'accept_terms')
     is distinct from saved
     or (select count(*) from public.identity_policy_receipts where user_id=person) <> 1
     or (select count(*) from public.identity_audit_log where user_id=person and action='identity_terms_accepted') <> 1 then
    raise exception 'policy receipt was not stored once';
  end if;

  -- Audit refusal must roll back the new receipt; notice is not terms consent.
  alter table public.identity_audit_log add constraint fixture_deny_notice
    check (action <> 'identity_privacy_notice_acknowledged') not valid;
  begin
    perform public.identity_record_policy_receipt(person,active_session,'privacy_notice','v1',notice,'acknowledge_privacy_notice');
    raise exception 'expected audit insert to fail';
  exception when check_violation then null;
  end;
  if exists(select 1 from public.identity_policy_receipts where kind='privacy_notice') then
    raise exception 'audit refusal still left a receipt';
  end if;
  alter table public.identity_audit_log drop constraint fixture_deny_notice;
  if public.identity_record_policy_receipt(person,active_session,'privacy_notice','v1',notice,'acknowledge_privacy_notice') is null then
    raise exception 'privacy notice acknowledgement refused';
  end if;
  if (select count(*) from public.identity_policy_receipts where user_id=person) <> 2 then
    raise exception 'privacy notice acknowledgement failed';
  end if;

  update public.identity_policy_documents set is_current=false where kind='terms' and version='v1';
  update public.identity_policy_documents set is_current=true where kind='terms' and version='v2';
  if public.identity_record_policy_receipt(person,active_session,'terms','v1',v1,'accept_terms') is not null
     or exists(select 1 from public.identity_policy_receipts where user_id=person and kind='terms' and version='v2') then
    raise exception 'new version inherited acceptance or stale version was accepted';
  end if;
  if public.identity_record_policy_receipt(person,active_session,'terms','v2',v2,'accept_terms') is null then
    raise exception 'current version was refused';
  end if;
  if not exists(select 1 from public.identity_policy_receipts where user_id=person and kind='terms' and version='v1' and recorded_at=saved) then
    raise exception 'new version inherited, replaced or failed to add acceptance';
  end if;
  delete from auth.sessions where id=active_session;
  if public.identity_record_policy_receipt(person,active_session,'terms','v2',v2,'accept_terms') is not null then
    raise exception 'revoked session still accepted';
  end if;
  delete from auth.users where id=person;
  if exists(select 1 from public.identity_policy_receipts where user_id=person) then
    raise exception 'account deletion did not remove receipts';
  end if;
end
$test$;
rollback;
