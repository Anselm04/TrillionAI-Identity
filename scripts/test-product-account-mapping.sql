begin;
insert into auth.users(id) values
('13000000-0000-4000-8000-000000000001'),
('13000000-0000-4000-8000-000000000002');
set local role service_role;
do $test$
declare
  a constant uuid := '13000000-0000-4000-8000-000000000001';
  b constant uuid := '13000000-0000-4000-8000-000000000002';
  unknown_user constant uuid := '13000000-0000-4000-8000-000000000003';
  batch constant uuid := '23000000-0000-4000-8000-000000000001';
  digest constant text := repeat('a',64);
  dependency uuid;
begin
  if has_function_privilege('authenticated','public.identity_import_product_account_mapping(text,uuid,text,uuid[])','EXECUTE') then
    raise exception 'mapping function allowed user writes';
  end if;
  if public.identity_import_product_account_mapping('example',batch,digest,array[a,a]) then
    raise exception 'duplicate account accepted';
  end if;
  begin
    perform public.identity_import_product_account_mapping('example',batch,digest,array[a,unknown_user]);
    raise exception 'unknown provider account accepted';
  exception when foreign_key_violation then null;
  end;
  if exists(select 1 from public.identity_product_mapping_imports where batch_id=batch) then
    raise exception 'failed batch was left in the audit registry';
  end if;
  if not public.identity_import_product_account_mapping('example',batch,digest,array[a,b]) then
    raise exception 'verified batch import failed';
  end if;
  select id into strict dependency from public.identity_product_erasure_dependencies
    where user_id=a and product='example';
  if not public.identity_record_product_erasure(dependency,'example',digest) then
    raise exception 'dependency cleanup did not finalize';
  end if;
  if not public.identity_import_product_account_mapping('example',batch,digest,array[a,b]) then
    raise exception 'exact batch retry failed';
  end if;
  if public.identity_has_product_erasure_dependencies(a) or not public.identity_has_product_erasure_dependencies(b) then
    raise exception 'replay restored released dependency or removed outstanding dependency';
  end if;
  if public.identity_import_product_account_mapping('example',batch,repeat('b',64),array[b]) then
    raise exception 'conflicting batch reuse accepted';
  end if;
  if (select count(*) from public.identity_audit_log where action='product_account_mapping_imported')<>1 then
    raise exception 'incorrect import audit count';
  end if;
end;
$test$;
rollback;
