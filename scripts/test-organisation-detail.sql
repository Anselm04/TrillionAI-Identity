\set ON_ERROR_STOP on
begin;
insert into auth.users(id) values
  ('21160000-0000-4000-8000-000000000001'),
  ('21160000-0000-4000-8000-000000000002');
insert into auth.sessions(id,user_id,not_after) values
  ('31160000-0000-4000-8000-000000000001','21160000-0000-4000-8000-000000000001',null),
  ('31160000-0000-4000-8000-000000000002','21160000-0000-4000-8000-000000000002',null),
  ('31160000-0000-4000-8000-000000000003','21160000-0000-4000-8000-000000000001',now()-interval '1 second');
insert into public.identity_organisations(id,name) values
  ('41160000-0000-4000-8000-000000000001','Synthetic active'),
  ('41160000-0000-4000-8000-000000000002','Synthetic foreign'),
  ('41160000-0000-4000-8000-000000000003','Synthetic suspended');
insert into public.identity_memberships(organisation_id,user_id,role,status) values
  ('41160000-0000-4000-8000-000000000001','21160000-0000-4000-8000-000000000001','customer','active'),
  ('41160000-0000-4000-8000-000000000002','21160000-0000-4000-8000-000000000002','owner','active'),
  ('41160000-0000-4000-8000-000000000003','21160000-0000-4000-8000-000000000001','staff','suspended');

set local role service_role;
do $test$
declare
  actor constant uuid := '21160000-0000-4000-8000-000000000001';
  current_session constant uuid := '31160000-0000-4000-8000-000000000001';
  org constant uuid := '41160000-0000-4000-8000-000000000001';
  expected jsonb := jsonb_build_object('organisation',jsonb_build_object('id',org,'name','Synthetic active'),'role','customer');
begin
  if has_function_privilege('anon','public.identity_organisation_detail(uuid,uuid,uuid)','execute')
   or has_function_privilege('authenticated','public.identity_organisation_detail(uuid,uuid,uuid)','execute') then
    raise exception 'account database roles must not read tenant details directly';
  end if;
  if public.identity_organisation_detail(actor,current_session,org) is distinct from expected then
    raise exception 'active customer did not receive their exact minimal detail';
  end if;
  if public.identity_organisation_detail(actor,current_session,'41160000-0000-4000-8000-000000000002') is not null
   or public.identity_organisation_detail(actor,current_session,'41160000-0000-4000-8000-000000000003') is not null
   or public.identity_organisation_detail(actor,'31160000-0000-4000-8000-000000000002',org) is not null
   or public.identity_organisation_detail(actor,'31160000-0000-4000-8000-000000000003',org) is not null then
    raise exception 'detail accepted a foreign, suspended or stale session scope';
  end if;
end;
$test$;
reset role;
delete from auth.sessions where id='31160000-0000-4000-8000-000000000001';
set local role service_role;
do $test$
begin
  if public.identity_organisation_detail(
    '21160000-0000-4000-8000-000000000001','31160000-0000-4000-8000-000000000001','41160000-0000-4000-8000-000000000001'
  ) is not null then
    raise exception 'revoked session retained detail access';
  end if;
end;
$test$;
reset role;
insert into auth.sessions(id,user_id,not_after)
  values ('31160000-0000-4000-8000-000000000004','21160000-0000-4000-8000-000000000001',null);
delete from public.identity_memberships where organisation_id='41160000-0000-4000-8000-000000000001';
set local role service_role;
do $test$
begin
  if public.identity_organisation_detail(
    '21160000-0000-4000-8000-000000000001','31160000-0000-4000-8000-000000000004','41160000-0000-4000-8000-000000000001'
  ) is not null then
    raise exception 'removed membership retained detail access';
  end if;
  raise notice 'PASS: atomic caller, active session and active tenant membership scope';
end;
$test$;
rollback;
