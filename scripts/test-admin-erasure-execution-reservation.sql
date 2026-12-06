begin;
do $test$
declare
 actor constant uuid := 'a9400000-0000-4000-8000-000000000001';
 subject constant uuid := 'a9400000-0000-4000-8000-000000000002';
 approval constant uuid := 'a9400000-0000-4000-8000-000000000003';
 operation constant uuid := 'a9400000-0000-4000-8000-000000000004';
 plan constant text := repeat('a',64);
 bundle constant text := repeat('b',64);
 expiry constant timestamptz := statement_timestamp()+interval '5 minutes';
 good_until constant timestamptz := statement_timestamp()+interval '4 minutes';
begin
 insert into auth.users(id,email) values(actor,'reserve-owner@example.invalid'),(subject,'reserve-subject@example.invalid');
 delete from public.identity_global_roles where role='owner';
 insert into public.identity_global_roles(user_id,role) values(actor,'owner');
 insert into public.identity_admin_erasure_approvals(approval_id,operation_id,subject_id,requester_id,cleanup_plan_sha256,signed_packet_sha256,expires_at)
 values(approval,operation,subject,actor,plan,repeat('c',64),expiry);

 if public.identity_reserve_admin_erasure_execution(operation,subject,actor,plan,bundle,good_until) then
  raise exception 'reservation allowed before preparation';
 end if;
 if not public.identity_prepare_admin_erasure(approval,operation,subject,actor,plan) then
  raise exception 'fixture preparation refused';
 end if;
 if public.identity_reserve_admin_erasure_execution(operation,subject,actor,plan,'invalid',good_until)
 or public.identity_reserve_admin_erasure_execution(operation,subject,actor,plan,bundle,statement_timestamp())
 or public.identity_reserve_admin_erasure_execution(operation,subject,actor,plan,bundle,expiry+interval '1 minute')
 or public.identity_reserve_admin_erasure_execution(operation,subject,actor,repeat('d',64),bundle,good_until)
 then raise exception 'invalid reservation accepted'; end if;
 if not public.identity_reserve_admin_erasure_execution(operation,subject,actor,plan,bundle,good_until) then
  raise exception 'valid reservation refused';
 end if;
 if public.identity_reserve_admin_erasure_execution(operation,subject,actor,plan,repeat('e',64),good_until)
 or public.identity_abort_admin_erasure(operation,subject,actor,plan)
 then raise exception 'reserved operation replayed or cancelled'; end if;
 if not exists(select 1 from public.identity_admin_erasure_approvals
  where approval_id=approval and finality_bundle_sha256=bundle and finality_valid_until=good_until)
 or not exists(select 1 from public.identity_admin_erasure_freezes where subject_id=subject and operation_id=operation)
 or not exists(select 1 from auth.users where id=subject and deleted_at is null)
 or (select count(*) from public.identity_audit_log
  where subject_user_id=subject and action='admin_erasure_execution_reserved')<>1
 then raise exception 'reservation did not durably retain exact audit, evidence and freeze'; end if;
 if has_function_privilege('service_role',
  'public.identity_reserve_admin_erasure_execution(uuid,uuid,uuid,text,text,timestamptz)','execute')
 then raise exception 'runtime can reserve execution'; end if;
end;
$test$;
rollback;
