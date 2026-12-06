begin;
do $test$
declare
 actor constant uuid := 'a9300000-0000-4000-8000-000000000001';
 subject constant uuid := 'a9300000-0000-4000-8000-000000000002';
 operation constant uuid := 'a9300000-0000-4000-8000-000000000003';
 approval constant uuid := 'a9300000-0000-4000-8000-000000000004';
begin
 insert into auth.users(id,email) values(actor,'freeze-owner@example.invalid'),(subject,'freeze-subject@example.invalid');
 delete from public.identity_global_roles where role='owner';
 insert into public.identity_global_roles(user_id,role) values(actor,'owner');
 insert into public.identity_admin_erasure_approvals(approval_id,operation_id,subject_id,requester_id,cleanup_plan_sha256,signed_packet_sha256,expires_at)
 values(approval,operation,subject,actor,repeat('a',64),repeat('b',64),now()+interval '5 minutes');
 if public.identity_start_admin_erasure_freeze(operation,subject) then raise exception 'unconsumed approval accepted'; end if;
 insert into public.identity_product_erasure_dependencies(user_id,product) values(subject,'fixture');
 if not public.identity_consume_admin_erasure_approval(approval,operation,subject,actor,repeat('a',64)) then raise exception 'approval refused'; end if;
 if not public.identity_start_admin_erasure_freeze(operation,subject) then raise exception 'freeze refused'; end if;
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
 if has_function_privilege('service_role','public.identity_start_admin_erasure_freeze(uuid,uuid)','execute') then raise exception 'runtime may activate freeze'; end if;
end;
$test$;
rollback;
