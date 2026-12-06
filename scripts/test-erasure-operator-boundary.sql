begin;
do $test$
declare principal text;
begin
  foreach principal in array array['anon','authenticated','service_role','supabase_auth_admin'] loop
    if has_function_privilege(principal,'public.identity_record_product_erasure(uuid,text,text)','execute') then
      raise exception 'ordinary application or Auth principal retained permission to release erasure holds';
    end if;
  end loop;
  if not has_function_privilege('service_role','public.identity_has_product_erasure_dependencies(uuid)','execute') then
    raise exception 'the API lost its necessary read-only erasure check';
  end if;
  if not has_function_privilege(current_user,'public.identity_record_product_erasure(uuid,text,text)','execute') then
    raise exception 'the existing independent database operator cannot record verified evidence';
  end if;
end
$test$;
rollback;
