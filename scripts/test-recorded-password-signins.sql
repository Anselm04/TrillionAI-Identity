\set ON_ERROR_STOP on
begin;
insert into auth.users (id) values
  ('10860000-0000-4000-8000-000000000001'),
  ('10860000-0000-4000-8000-000000000002'),
  ('10860000-0000-4000-8000-000000000003');
insert into auth.sessions (id,user_id,not_after) values
  ('20860000-0000-4000-8000-000000000001','10860000-0000-4000-8000-000000000001',null),
  ('20860000-0000-4000-8000-000000000002','10860000-0000-4000-8000-000000000002',null),
  ('20860000-0000-4000-8000-000000000003','10860000-0000-4000-8000-000000000001',now()-interval '1 minute'),
  ('20860000-0000-4000-8000-000000000004','10860000-0000-4000-8000-000000000003',null);
insert into public.identity_audit_log (user_id,action,created_at)
select '10860000-0000-4000-8000-000000000001','login',now()-n*interval '1 minute'
from generate_series(1,30) n;
insert into public.identity_audit_log (user_id,action,created_at) values
  ('10860000-0000-4000-8000-000000000001','login',now()-interval '31 days'),
  ('10860000-0000-4000-8000-000000000001','login',now()+interval '1 minute'),
  ('10860000-0000-4000-8000-000000000001','logout',now()),
  ('10860000-0000-4000-8000-000000000002','login',now()-interval '10 seconds'),
  (null,'login',now());

set local role service_role;
do $test$
declare
  caller constant uuid := '10860000-0000-4000-8000-000000000001';
  current_session constant uuid := '20860000-0000-4000-8000-000000000001';
  history jsonb;
  expected jsonb;
begin
  if has_function_privilege('anon','public.identity_list_recorded_password_signins(uuid,uuid)','execute')
   or has_function_privilege('authenticated','public.identity_list_recorded_password_signins(uuid,uuid)','execute') then
    raise exception 'recorded sign-in history visible to client database roles';
  end if;
  history := public.identity_list_recorded_password_signins(caller,current_session);
  select jsonb_agg(jsonb_build_object('signed_in_at',now()-n*interval '1 minute') order by n)
  into expected from generate_series(1,25) n;
  if history is distinct from expected then
    raise exception 'history not bounded, ordered, caller-scoped or minimal';
  end if;
  if public.identity_list_recorded_password_signins(caller,'20860000-0000-4000-8000-000000000002') is not null
   or public.identity_list_recorded_password_signins(caller,'20860000-0000-4000-8000-000000000003') is not null
   or public.identity_list_recorded_password_signins(caller,null) is not null
   or public.identity_list_recorded_password_signins(null,current_session) is not null then
    raise exception 'history accepted a missing, expired or cross-account session';
  end if;
  if public.identity_list_recorded_password_signins(
    '10860000-0000-4000-8000-000000000003','20860000-0000-4000-8000-000000000004'
  ) is distinct from '[]'::jsonb then
    raise exception 'a valid account without records did not return an empty list';
  end if;
end;
$test$;
reset role;
delete from auth.sessions where id='20860000-0000-4000-8000-000000000001';
set local role service_role;
do $test$
begin
  if public.identity_list_recorded_password_signins(
    '10860000-0000-4000-8000-000000000001','20860000-0000-4000-8000-000000000001'
  ) is not null then
    raise exception 'revoked session retained access to recorded history';
  end if;
  raise notice 'PASS: recent date-only Identity sign-ins and exact session scope';
end;
$test$;
rollback;
