begin;
do $test$
declare
 actor constant uuid := 'a9300000-0000-4000-8000-000000000001';
 subject constant uuid := 'a9300000-0000-4000-8000-000000000002';
 operation constant uuid := 'a9300000-0000-4000-8000-000000000003';
 blocked_subject constant uuid := 'a9300000-0000-4000-8000-000000000005';
 blocked_operation constant uuid := 'a9300000-0000-4000-8000-000000000006';
 blocked_approval constant uuid := 'a9300000-0000-4000-8000-000000000007';
 approval constant uuid := 'a9300000-0000-4000-8000-000000000004';
begin
 insert into auth.users(id,email) values(actor,'freeze-owner@example.invalid'),(subject,'freeze-subject@example.invalid');
 delete from public.identity_global_roles where role='owner';
 insert into public.identity_global_roles(user_id,role) values(actor,'owner');
 insert into public.identity_admin_erasure_approvals(approval_id,operation_id,subject_id,requester_id,cleanup_plan_sha256,signed_packet_sha256,expires_at)
 values(approval,operation,subject,actor,repeat('a',64),repeat('b',64),now()+interval '5 minutes');
 if public.identity_start_admin_erasure_freeze(operation,subject) then raise exception 'unconsumed approval accepted'; end if;
 insert into public.identity_product_erasure_dependencies(user_id,product) values(subject,'fixture');
 insert into auth.sessions(id,user_id) values('a9300000-0000-4000-8000-000000000010',subject);
 if public.identity_prepare_admin_erasure(approval,operation,subject,actor,repeat('c',64)) then raise exception 'wrong plan accepted'; end if;
 if not exists(select 1 from auth.sessions where user_id=subject) then raise exception 'invalid approval revoked session'; end if;
 if not public.identity_prepare_admin_erasure(approval,operation,subject,actor,repeat('a',64)) then raise exception 'atomic preparation refused'; end if;
 if exists(select 1 from auth.sessions where user_id=subject) then raise exception 'session survived preparation'; end if;
 begin
 insert into auth.sessions(id,user_id) values('a9300000-0000-4000-8000-000000000011',subject);
 raise exception 'new session allowed during freeze';
 exception when insufficient_privilege then null;
 end;
 if public.identity_prepare_admin_erasure(approval,operation,subject,actor,repeat('a',64)) then raise exception 'replay accepted'; end if;
 if not exists(select 1 from public.identity_admin_erasure_approvals where approval_id=approval and consumed_at is not null) then raise exception 'approval not consumed'; end if;
 if not exists(select 1 from public.identity_admin_erasure_freezes where subject_id=subject and operation_id=operation) then raise exception 'freeze not created'; end if;
 -- A pre-existing freeze blocks the new approval; consumption must roll back.
 insert into auth.users(id,email) values(blocked_subject,'freeze-blocked@example.invalid');
 insert into public.identity_admin_erasure_approvals(approval_id,operation_id,subject_id,requester_id,cleanup_plan_sha256,signed_packet_sha256,expires_at)
 values(blocked_approval,blocked_operation,blocked_subject,actor,repeat('d',64),repeat('e',64),now()+interval '5 minutes');
 -- Simulate an already occupied subject freeze using a separate prior operation.
 insert into public.identity_admin_erasure_approvals(approval_id,operation_id,subject_id,requester_id,cleanup_plan_sha256,signed_packet_sha256,expires_at,consumed_at)
 values('a9300000-0000-4000-8000-000000000008','a9300000-0000-4000-8000-000000000009',blocked_subject,actor,repeat('d',64),repeat('f',64),now()+interval '5 minutes',now());
 insert into public.identity_admin_erasure_freezes(subject_id,operation_id)
 values(blocked_subject,'a9300000-0000-4000-8000-000000000009');
 if public.identity_prepare_admin_erasure(blocked_approval,blocked_operation,blocked_subject,actor,repeat('d',64)) then raise exception 'conflicting freeze accepted'; end if;
 if exists(select 1 from public.identity_admin_erasure_approvals where approval_id=blocked_approval and consumed_at is not null) then raise exception 'failed freeze consumed approval'; end if;
 if has_function_privilege('service_role','public.identity_prepare_admin_erasure(uuid,uuid,uuid,uuid,text)','execute') then raise exception 'runtime may prepare administrative erasure'; end if;
 begin
 insert into public.identity_product_erasure_dependencies(user_id,product) values(subject,'another');
 raise exception 'new dependency allowed';
 exception when insufficient_privilege then null;
 end;
 begin
 insert into public.identity_stripe_customers(user_id,stripe_customer_id) values(subject,'cus_FreezeFixture');
 raise exception 'new billing association allowed';
 exception when insufficient_privilege then null;
 end;
 if not exists(select 1 from public.identity_product_erasure_dependencies where user_id=subject and product='fixture') then raise exception 'existing asset lost'; end if;
 if public.identity_admin_erasure_local_ready(operation,subject,actor,repeat('a',64)) then raise exception 'pending product cleanup accepted'; end if;
 perform public.identity_record_product_erasure((select id from public.identity_product_erasure_dependencies where user_id=subject and product='fixture'),'fixture',repeat('a',64));
 if not public.identity_admin_erasure_local_ready(operation,subject,actor,repeat('a',64)) then raise exception 'locally ready account refused'; end if;
 if public.identity_admin_erasure_local_ready(operation,subject,actor,repeat('c',64)) then raise exception 'wrong cleanup plan accepted'; end if;
 update public.identity_admin_erasure_approvals set revoked_at=clock_timestamp() where approval_id=approval;
 if public.identity_admin_erasure_local_ready(operation,subject,actor,repeat('a',64)) then raise exception 'revoked approval accepted'; end if;
 if not exists(select 1 from public.identity_admin_erasure_freezes where subject_id=subject) then raise exception 'readiness released freeze'; end if;
 if has_function_privilege('service_role','public.identity_admin_erasure_local_ready(uuid,uuid,uuid,text)','execute') then raise exception 'runtime may inspect operator readiness'; end if;
 if public.identity_abort_admin_erasure(operation,subject,actor,repeat('c',64)) then raise exception 'wrong plan aborted freeze'; end if;
 if not public.identity_abort_admin_erasure(operation,subject,actor,repeat('a',64)) then raise exception 'authorized abort refused'; end if;
 if exists(select 1 from public.identity_admin_erasure_freezes where subject_id=subject) then raise exception 'aborted freeze remained'; end if;
 if not exists(select 1 from auth.users where id=subject) then raise exception 'abort removed account'; end if;
 if public.identity_prepare_admin_erasure(approval,operation,subject,actor,repeat('a',64)) then raise exception 'aborted approval reused'; end if;
 if public.identity_abort_admin_erasure(operation,subject,actor,repeat('a',64)) then raise exception 'abort replay accepted'; end if;
 if has_function_privilege('service_role','public.identity_abort_admin_erasure(uuid,uuid,uuid,text)','execute') then raise exception 'runtime may abort administrative erasure'; end if;
 insert into auth.sessions(id,user_id) values('a9300000-0000-4000-8000-000000000012',subject);
 if has_function_privilege('service_role','public.identity_start_admin_erasure_freeze(uuid,uuid)','execute') then raise exception 'runtime may activate freeze'; end if;
end;
$test$;
rollback;
