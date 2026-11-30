begin;
do $test$
begin
 if has_function_privilege('authenticated','public.identity_before_user_created(jsonb)','EXECUTE')
  or has_function_privilege('service_role','public.identity_before_user_created(jsonb)','EXECUTE')
  or has_table_privilege('supabase_auth_admin','public.identity_signup_domains','SELECT') then
   raise exception 'invalid hook permissions';
 end if;
end;
$test$;

set local role supabase_auth_admin;
do $test$
begin
 if public.identity_before_user_created('{"user":{"email":"user@example.org"}}') <> '{}'::jsonb then
  raise exception 'empty configuration should preserve existing signup';
 end if;
end;
$test$;
reset role;

insert into public.identity_signup_domains(domain,policy) values ('disposable.example','deny');
set local role supabase_auth_admin;
do $test$
begin
 if public.identity_before_user_created('{"user":{"email":"user@DISPOSABLE.EXAMPLE"}}')->'error'->>'http_code' is distinct from '403'
  or public.identity_before_user_created('{"user":{"email":"user@example.org"}}') <> '{}'::jsonb then
   raise exception 'deny-only policy did not behave as configured';
 end if;
end;
$test$;
reset role;

insert into public.identity_signup_domains(domain,policy) values ('company.example','allow');
set local role supabase_auth_admin;
do $test$
declare
 denied text;
begin
 if public.identity_before_user_created('{"user":{"email":"user@COMPANY.EXAMPLE"}}') <> '{}'::jsonb then
   raise exception 'exact allowed domain was denied';
 end if;
 foreach denied in array array[
  'user@staff.company.example','user@company.example.evil.example','user@company.example@other.example',
  'user@company.example ', 'invalid'
 ] loop
  if public.identity_before_user_created(jsonb_build_object('user',jsonb_build_object('email',denied)))
      ->'error'->>'http_code' is distinct from '403' then
   raise exception 'allowlist bypass';
  end if;
 end loop;
 if public.identity_before_user_created('{"user":{}}')->'error'->>'http_code' is distinct from '403' then
   raise exception 'missing email bypassed allowlist';
 end if;
end;
$test$;
rollback;
