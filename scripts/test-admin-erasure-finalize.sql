begin;
do $test$
declare
 actor constant uuid := 'a9400000-0000-4000-8000-000000000001';
 subject constant uuid := 'a9400000-0000-4000-8000-000000000002';
 operation constant uuid := 'a9400000-0000-4000-8000-000000000003';
 approval constant uuid := 'a9400000-0000-4000-8000-000000000004';
 expiry timestamptz := now()+interval '4 minutes';
begin
 insert into auth.users(id,email) values(actor,'final-owner@example.invalid'),(subject,'final-subject@example.invalid');
 delete from public.identity_global_roles where role='owner';
 insert into public.identity_global_roles(user_id,role) values(actor,'owner');
 insert into public.identity_admin_erasure_approvals(approval_id,operation_id,subject_id,requester_id,cleanup_plan_sha256,signed_packet_sha256,expires_at)
 values(approval,operation,subject,actor,repeat('a',64),repeat('b',64),now()+interval '5 minutes');
 if public.identity_finalize_admin_erasure(approval,operation,subject,actor,repeat('a',64),repeat('b',64),repeat('c',64),expiry) then raise exception 'unprepared deletion accepted'; end if;
 if not public.identity_prepare_admin_erasure(approval,operation,subject,actor,repeat('a',64)) then raise exception 'prepare refused'; end if;
 if public.identity_finalize_admin_erasure(approval,operation,subject,actor,repeat('a',64),repeat('d',64),repeat('c',64),expiry) then raise exception 'wrong packet accepted'; end if;
 if public.identity_finalize_admin_erasure(approval,operation,subject,actor,repeat('a',64),repeat('b',64),repeat('c',64),now()-interval '1 second') then raise exception 'expired finality accepted'; end if;
 if not exists(select 1 from public.identity_admin_erasure_freezes where subject_id=subject) then raise exception 'freeze lost'; end if;
 if not public.identity_finalize_admin_erasure(approval,operation,subject,actor,repeat('a',64),repeat('b',64),repeat('c',64),expiry) then raise exception 'valid finalization refused'; end if;
 if not public.identity_confirm_admin_erasure(operation,subject) then raise exception 'confirmation failed'; end if;
 if public.identity_finalize_admin_erasure(approval,operation,subject,actor,repeat('a',64),repeat('b',64),repeat('c',64),expiry) then raise exception 'replay accepted'; end if;
 if has_function_privilege('service_role','public.identity_finalize_admin_erasure(uuid,uuid,uuid,uuid,text,text,text,timestamptz)','execute') then raise exception 'runtime may delete'; end if;
end;
$test$;
rollback;
