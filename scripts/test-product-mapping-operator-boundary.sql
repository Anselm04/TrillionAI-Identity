begin;
do $test$
declare principal text;
begin
  foreach principal in array array['anon','authenticated','service_role','supabase_auth_admin'] loop
    if has_function_privilege(principal,'public.identity_import_product_account_mapping(text,uuid,text,uuid[])','execute')
      or has_table_privilege(principal,'public.identity_product_erasure_dependencies','insert') then
      raise exception 'runtime principal retained unverified mapping access';
    end if;
  end loop;
  if not has_function_privilege('service_role','public.identity_has_product_erasure_dependencies(uuid)','execute')
    or not has_table_privilege('service_role','public.identity_product_erasure_dependencies','select') then
    raise exception 'the application lost necessary read-only erasure readiness';
  end if;
  if not has_function_privilege(current_user,'public.identity_import_product_account_mapping(text,uuid,text,uuid[])','execute') then
    raise exception 'independent operator cannot import verified mapping evidence';
  end if;
end
$test$;
rollback;
