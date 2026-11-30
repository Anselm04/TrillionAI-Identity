begin;
insert into auth.users(id) values ('12000000-0000-4000-8000-000000000001');
insert into public.identity_product_erasure_dependencies(id,user_id,product)
values ('22000000-0000-4000-8000-000000000001','12000000-0000-4000-8000-000000000001','example');
do $test$
begin
  begin
    delete from auth.users where id = '12000000-0000-4000-8000-000000000001';
    raise exception 'provider identity unexpectedly deleted';
  exception when foreign_key_violation then null;
  end;
  if has_function_privilege('authenticated','public.identity_record_product_erasure(uuid,text,text)','EXECUTE')
     or has_table_privilege('service_role','public.identity_product_erasure_dependencies','DELETE') then
    raise exception 'dependency could be released outside the trusted receipt transaction';
  end if;
end;
$test$;
set local role service_role;
do $test$
declare
  subject constant uuid := '12000000-0000-4000-8000-000000000001';
  dependency constant uuid := '22000000-0000-4000-8000-000000000001';
  evidence constant text := repeat('a',64);
begin
  if not public.identity_has_product_erasure_dependencies(subject) then
    raise exception 'readiness did not detect dependency';
  end if;
  if public.identity_record_product_erasure(dependency,'other-product',evidence) then
    raise exception 'cross-product receipt accepted';
  end if;
  begin
    perform public.identity_record_product_erasure(dependency,'example','invalid');
    raise exception 'invalid evidence accepted';
  exception when check_violation then null;
  end;
  if not public.identity_has_product_erasure_dependencies(subject) then
    raise exception 'failed evidence removed the dependency';
  end if;
  if not public.identity_record_product_erasure(dependency,'example',evidence)
     or not public.identity_record_product_erasure(dependency,'example',evidence) then
    raise exception 'receipt or retry failed';
  end if;
  if public.identity_record_product_erasure(dependency,'example',repeat('b',64)) then
    raise exception 'conflicting replay accepted';
  end if;
  if public.identity_has_product_erasure_dependencies(subject) then
    raise exception 'verified receipt did not release dependency';
  end if;
  if (select count(*) from public.identity_audit_log where action='product_erasure_receipt_recorded') <> 1 then
    raise exception 'receipt audit was missing or duplicated';
  end if;
end;
$test$;
reset role;
delete from auth.users where id = '12000000-0000-4000-8000-000000000001';
rollback;
