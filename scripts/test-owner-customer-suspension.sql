begin;

delete from public.identity_global_roles where role='owner';
insert into auth.users(id,email_confirmed_at,banned_until) values
 ('84000000-0000-4000-8000-000000000001',now(),null),
 ('84000000-0000-4000-8000-000000000002',now(),null),
 ('84000000-0000-4000-8000-000000000003',now(),null),
 ('84000000-0000-4000-8000-000000000004',now(),now()+interval '1 day'),
 ('84000000-0000-4000-8000-000000000005',now(),null),
 ('84000000-0000-4000-8000-000000000006',now(),null);
insert into public.identity_global_roles(user_id,role) values
 ('84000000-0000-4000-8000-000000000001','owner'),
 ('84000000-0000-4000-8000-000000000003','admin');
insert into public.identity_organisations(id,name) values ('84100000-0000-4000-8000-000000000001','Fixture organisation');
insert into public.identity_memberships(organisation_id,user_id,role,status) values
 ('84100000-0000-4000-8000-000000000001','84000000-0000-4000-8000-000000000005','owner','active');
insert into auth.sessions(id,user_id,aal) values
 ('84200000-0000-4000-8000-000000000001','84000000-0000-4000-8000-000000000001','aal2'),
 ('84200000-0000-4000-8000-000000000002','84000000-0000-4000-8000-000000000001','aal1'),
 ('84200000-0000-4000-8000-000000000003','84000000-0000-4000-8000-000000000003','aal2'),
 ('84200000-0000-4000-8000-000000000004','84000000-0000-4000-8000-000000000002','aal1'),
 ('84200000-0000-4000-8000-000000000005','84000000-0000-4000-8000-000000000006','aal1');
insert into auth.refresh_tokens(session_id) values ('84200000-0000-4000-8000-000000000004'),
 ('84200000-0000-4000-8000-000000000005');

create function public.fixture_suspension_required_audit()
returns trigger language plpgsql set search_path='' as $test$
begin
 if new.action='customer_suspended' then raise exception using errcode='P5210',message='synthetic audit failure'; end if;
 return new;
end
$test$;
create trigger fixture_suspension_required_audit before insert on public.identity_audit_log
for each row execute function public.fixture_suspension_required_audit();

do $test$
declare
 owner_id constant uuid := '84000000-0000-4000-8000-000000000001';
 subject constant uuid := '84000000-0000-4000-8000-000000000002';
 admin_id constant uuid := '84000000-0000-4000-8000-000000000003';
 external_ban constant uuid := '84000000-0000-4000-8000-000000000004';
 team_owner constant uuid := '84000000-0000-4000-8000-000000000005';
 active_owner_session constant uuid := '84200000-0000-4000-8000-000000000001';
 old_session constant uuid := '84200000-0000-4000-8000-000000000004';
 peer_session constant uuid := '84200000-0000-4000-8000-000000000005';
 hold_id uuid;
 result jsonb;
 role_name text;
begin
 foreach role_name in array array['anon','authenticated','supabase_auth_admin'] loop
   if has_function_privilege(role_name,'public.identity_owner_customer_suspension(uuid,uuid,uuid,text,uuid)','execute')
      or has_table_privilege(role_name,'public.identity_customer_suspensions','select,insert,delete,update') then
     raise exception 'application or provider role has suspension access';
   end if;
 end loop;
 if has_table_privilege('service_role','public.identity_customer_suspensions','select,insert,delete,update')
   then raise exception 'service must use the scoped function'; end if;

 set local role service_role;
 if public.identity_owner_customer_suspension(admin_id,'84200000-0000-4000-8000-000000000003',subject,'suspend',null) is not null
   or public.identity_owner_customer_suspension(owner_id,'84200000-0000-4000-8000-000000000002',subject,'suspend',null) is not null
   or public.identity_owner_customer_suspension(owner_id,active_owner_session,owner_id,'suspend',null) is not null
   or public.identity_owner_customer_suspension(owner_id,active_owner_session,admin_id,'suspend',null) is not null
   or public.identity_owner_customer_suspension(owner_id,active_owner_session,team_owner,'suspend',null) is not null
   or public.identity_owner_customer_suspension(owner_id,active_owner_session,external_ban,'suspend',null) is not null
   or public.identity_owner_customer_suspension(owner_id,active_owner_session,external_ban,'restore',gen_random_uuid()) is not null then
   raise exception 'unauthorized or provider-owned state changed';
 end if;
 begin
   perform public.identity_owner_customer_suspension(owner_id,active_owner_session,subject,'suspend',null);
   raise exception 'mutation completed without the audit';
 exception when sqlstate 'P5210' then null;
 end;
 reset role;
 if exists(select 1 from auth.users where id=subject and banned_until is not null)
   or exists(select 1 from public.identity_customer_suspensions where customer_id=subject)
   or not exists(select 1 from auth.refresh_tokens where session_id=old_session) then
   raise exception 'audit failure did not roll back the entire change';
 end if;
 drop trigger fixture_suspension_required_audit on public.identity_audit_log;

 set local role service_role;
 result := public.identity_owner_customer_suspension(owner_id,active_owner_session,subject,'suspend',null);
 hold_id := (result->>'suspension_id')::uuid;
 if result->>'state' is distinct from 'suspended' or hold_id is null
   or public.identity_owner_customer_suspension(owner_id,active_owner_session,subject,'inspect',null) is distinct from result
   or public.identity_owner_customer_suspension(owner_id,active_owner_session,subject,'restore',gen_random_uuid()) is not null then
   raise exception 'exact audited hold/inspection contract failed';
 end if;
 reset role;
 if exists(select 1 from auth.sessions where id=old_session)
   or exists(select 1 from auth.refresh_tokens where session_id=old_session)
   or not exists(select 1 from auth.refresh_tokens where session_id=peer_session)
   or not exists(select 1 from auth.users where id=subject and banned_until>now()) then
   raise exception 'subject credentials were not revoked or peer was affected';
 end if;
 begin
   insert into auth.sessions(id,user_id) values(gen_random_uuid(),subject);
   raise exception 'new session issued during hold';
 exception when insufficient_privilege then null;
 end;
 -- An independent provider change must not be overwritten on restore.
 update auth.users set banned_until=now()+interval '2 days' where id=subject;
 set local role service_role;
 if public.identity_owner_customer_suspension(owner_id,active_owner_session,subject,'restore',hold_id) is not null then
   raise exception 'restoration overwrote an external provider decision';
 end if;
 reset role;
 update auth.users set banned_until=(select provider_until from public.identity_customer_suspensions where customer_id=subject)
   where id=subject;
 set local role service_role;
 if public.identity_owner_customer_suspension(owner_id,active_owner_session,subject,'restore',hold_id)
   is distinct from '{"state":"restored"}'::jsonb then raise exception 'exact hold was not restored'; end if;
 if public.identity_owner_customer_suspension(owner_id,active_owner_session,subject,'restore',hold_id) is not null then
   raise exception 'restoration replay acted twice';
 end if;
 reset role;
 if public.identity_session_active(subject,old_session)
   or exists(select 1 from auth.refresh_tokens where session_id=old_session)
   or (select count(*) from public.identity_audit_log where user_id=owner_id and subject_user_id=subject
        and action in ('customer_suspended','customer_suspension_inspected','customer_reactivated')) <> 3 then
   raise exception 'restore revived old credentials or audit was not attributable';
 end if;
 insert into auth.sessions(id,user_id) values(gen_random_uuid(),subject);
end
$test$;

rollback;
