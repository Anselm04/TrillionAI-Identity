\set ON_ERROR_STOP on
begin;
insert into auth.users(id) values
 ('51130000-0000-4000-8000-000000000001'),
 ('51130000-0000-4000-8000-000000000002'),
 ('51130000-0000-4000-8000-000000000003');
insert into auth.sessions(id,user_id,not_after) values
 ('61130000-0000-4000-8000-000000000001','51130000-0000-4000-8000-000000000001',null),
 ('61130000-0000-4000-8000-000000000002','51130000-0000-4000-8000-000000000002',null),
 ('61130000-0000-4000-8000-000000000003','51130000-0000-4000-8000-000000000003',null),
 ('61130000-0000-4000-8000-000000000004','51130000-0000-4000-8000-000000000001',now()-interval '1 second');
insert into public.identity_organisations(id,name)
 values ('71130000-0000-4000-8000-000000000001','Disposable private roster');
insert into public.identity_memberships(organisation_id,user_id,role,status) values
 ('71130000-0000-4000-8000-000000000001','51130000-0000-4000-8000-000000000001','owner','active'),
 ('71130000-0000-4000-8000-000000000001','51130000-0000-4000-8000-000000000002','staff','active'),
 ('71130000-0000-4000-8000-000000000001','51130000-0000-4000-8000-000000000003','customer','active');

set local role service_role;
do $test$
declare
  owner_id constant uuid := '51130000-0000-4000-8000-000000000001';
  owner_s constant uuid := '61130000-0000-4000-8000-000000000001';
  staff_id constant uuid := '51130000-0000-4000-8000-000000000002';
  staff_s constant uuid := '61130000-0000-4000-8000-000000000002';
  cust_id constant uuid := '51130000-0000-4000-8000-000000000003';
  cust_s constant uuid := '61130000-0000-4000-8000-000000000003';
  org constant uuid := '71130000-0000-4000-8000-000000000001';
  denied constant jsonb := '{"denied":true}';
begin
  if has_function_privilege('anon','public.identity_private_organisation_page(uuid,uuid,uuid,uuid,text)','execute')
   or has_function_privilege('authenticated','public.identity_private_organisation_page(uuid,uuid,uuid,uuid,text)','execute') then
    raise exception 'private roster visible through browser database roles';
  end if;
  if pg_catalog.jsonb_array_length(public.identity_private_organisation_page(staff_id,staff_s,org,null,'members')->'members')
     is distinct from 3 then
    raise exception 'valid staff roster not preserved';
  end if;
  if public.identity_private_organisation_page(owner_id,owner_s,org,null,'invitations')
     is distinct from '{"invitations":[],"next_cursor":null}'::jsonb then
    raise exception 'authorized empty invite result not preserved';
  end if;
  if public.identity_private_organisation_page(staff_id,staff_s,org,null,'invitations') is distinct from denied
   or public.identity_private_organisation_page(cust_id,cust_s,org,null,'members') is distinct from denied
   or public.identity_private_organisation_page(owner_id,staff_s,org,null,'members') is distinct from denied
   or public.identity_private_organisation_page(owner_id,'61130000-0000-4000-8000-000000000004',org,null,'invitations') is distinct from denied then
    raise exception 'an unauthorized tenant role or expired/wrong session received a private page';
  end if;
end;
$test$;
reset role;
delete from auth.sessions where id='61130000-0000-4000-8000-000000000001';
set local role service_role;
do $test$
begin
  if public.identity_private_organisation_page(
      '51130000-0000-4000-8000-000000000001','61130000-0000-4000-8000-000000000001',
      '71130000-0000-4000-8000-000000000001',null,'invitations'
     ) is distinct from '{"denied":true}'::jsonb then
    raise exception 'revoked session retained invitation visibility';
  end if;
  raise notice 'PASS: private tenant roster and invitation reads recheck the exact session';
end;
$test$;
rollback;
