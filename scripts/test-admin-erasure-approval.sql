begin;
do $test$
declare
 owner_id constant uuid := 'a9200000-0000-4000-8000-000000000001';
 subject constant uuid := 'a9200000-0000-4000-8000-000000000002';
 approval constant uuid := 'a9200000-0000-4000-8000-000000000003';
 operation constant uuid := 'a9200000-0000-4000-8000-000000000004';
 plan constant text := repeat('a',64);
begin
 insert into auth.users(id,email) values(owner_id,'erasure-owner@example.invalid'),(subject,'erasure-subject@example.invalid');
 delete from public.identity_global_roles where role='owner';
 insert into public.identity_global_roles(user_id,role) values(owner_id,'owner');
 insert into public.identity_admin_erasure_approvals(approval_id,operation_id,subject_id,requester_id,cleanup_plan_sha256,signed_packet_sha256,expires_at)
 values(approval,operation,subject,owner_id,plan,repeat('b',64),now()+interval '5 minutes');
 if has_function_privilege('service_role','public.identity_consume_admin_erasure_approval(uuid,uuid,uuid,uuid,text)','execute')
 or has_table_privilege('authenticated','public.identity_admin_erasure_approvals','insert') then raise exception 'approval boundary exposed'; end if;
 if public.identity_consume_admin_erasure_approval(approval,operation,subject,owner_id,repeat('c',64)) then raise exception 'wrong plan accepted'; end if;
 if not public.identity_consume_admin_erasure_approval(approval,operation,subject,owner_id,plan) then raise exception 'valid approval refused'; end if;
 if public.identity_consume_admin_erasure_approval(approval,operation,subject,owner_id,plan) then raise exception 'approval replay accepted'; end if;
 if not exists(select 1 from auth.users where id=subject) or
 (select count(*) from public.identity_audit_log where user_id=owner_id and subject_user_id=subject and action='admin_erasure_preparation_authorized')<>1 then raise exception 'preparation altered account or audit incorrect'; end if;
end;
$test$;
rollback;
