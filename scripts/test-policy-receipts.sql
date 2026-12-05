-- Disposable PostgreSQL only; these are fabricated document digests.
begin;
insert into auth.users(id) values
 ('75200000-0000-4000-8000-000000000001'), ('75200000-0000-4000-8000-000000000002');
insert into auth.sessions(id,user_id,not_after) values
 ('75200000-0000-4000-8001-000000000001','75200000-0000-4000-8000-000000000001',null),
 ('75200000-0000-4000-8001-000000000002','75200000-0000-4000-8000-000000000002',now()-interval '1 day'),
 ('75200000-0000-4000-8001-000000000003','75200000-0000-4000-8000-000000000002',null);

do $test$
declare
  person constant uuid := '75200000-0000-4000-8000-000000000001';
  other constant uuid := '75200000-0000-4000-8000-000000000002';
  active_session constant uuid := '75200000-0000-4000-8001-000000000001';
  expired_session constant uuid := '75200000-0000-4000-8001-000000000002';
  other_session constant uuid := '75200000-0000-4000-8001-000000000003';
  v1 constant text := repeat('a',64);
  v2 constant text := repeat('b',64);
  notice constant text := repeat('c',64);
  proc constant text := 'public.identity_record_policy_receipt(uuid,uuid,text,text,text,text)';
  receipt_table constant text := 'public.identity_policy_receipts';
  doc_table constant text := 'public.identity_policy_documents';
  saved timestamptz;
  docs jsonb;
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
  if has_function_privilege('authenticated','public.identity_list_current_policy_receipts(uuid,uuid)','execute')
     or not has_function_privilege('service_role','public.identity_list_current_policy_receipts(uuid,uuid)','execute')
     or public.identity_list_current_policy_receipts(person,active_session) is distinct from '[]'::jsonb
     or public.identity_list_current_policy_receipts(other,active_session) is not null
     or public.identity_list_current_policy_receipts(other,expired_session) is not null then
    raise exception 'policy list empty state, session or ACL failed';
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

  docs := public.identity_list_current_policy_receipts(person,active_session);
  if jsonb_array_length(docs) <> 2
     or docs #>> '{0,kind}' is distinct from 'privacy_notice'
     or docs #>> '{0,recorded_at}' is not null
     or docs #>> '{1,kind}' is distinct from 'terms'
     or (docs #>> '{1,recorded_at}')::timestamptz is distinct from saved then
    raise exception 'current policy status did not show only its own exact receipt';
  end if;

  docs := public.identity_list_current_policy_receipts(other,other_session);
  if jsonb_array_length(docs) <> 2 or docs #>> '{1,kind}' is distinct from 'terms'
     or docs #>> '{1,recorded_at}' is not null then
    raise exception 'another active account saw the caller receipt';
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
  docs := public.identity_list_current_policy_receipts(person,active_session);
  if docs #>> '{1,version}' is distinct from 'v2' or docs #>> '{1,recorded_at}' is not null then
    raise exception 'current policy status inherited an old receipt';
  end if;
  if public.identity_record_policy_receipt(person,active_session,'terms','v2',v2,'accept_terms') is null then
    raise exception 'current version was refused';
  end if;
  if not exists(select 1 from public.identity_policy_receipts where user_id=person and kind='terms' and version='v1' and recorded_at=saved) then
    raise exception 'new version inherited, replaced or failed to add acceptance';
  end if;
  if has_function_privilege('anon','public.identity_export_policy_receipt_page(uuid,uuid,text,text,integer)','execute')
     or not has_function_privilege('service_role','public.identity_export_policy_receipt_page(uuid,uuid,text,text,integer)','execute')
     or public.identity_export_policy_receipt_page(person,active_session,'terms',null,201) is not null
     or public.identity_export_policy_receipt_page(other,active_session,'terms',null,1) is not null
     or public.identity_export_policy_receipt_page(other,expired_session,'terms',null,1) is not null
     or public.identity_export_policy_receipt_page(other,other_session,'terms',null,1) is distinct from '[]'::jsonb then
    raise exception 'policy export ACL, limit or account scope failed';
  end if;
  docs := public.identity_export_policy_receipt_page(person,active_session,'terms',null,1);
  if jsonb_array_length(docs) <> 1 or docs #>> '{0,version}' is distinct from 'v1'
     or (docs #>> '{0,recorded_at}')::timestamptz is distinct from saved then
    raise exception 'policy export omitted or rewrote the older receipt';
  end if;
  docs := public.identity_export_policy_receipt_page(person,active_session,'terms','v1',1);
  if jsonb_array_length(docs) <> 1 or docs #>> '{0,version}' is distinct from 'v2'
     or public.identity_export_policy_receipt_page(person,active_session,'terms','v2',1) is distinct from '[]'::jsonb then
    raise exception 'policy export keyset pagination failed';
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
