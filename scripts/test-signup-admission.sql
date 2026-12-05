begin;

do $test$
declare
  hook constant text := 'public.identity_before_user_created(jsonb)';
  role_name text;
begin
  foreach role_name in array array['anon','authenticated','service_role','supabase_auth_admin'] loop
    if has_table_privilege(role_name,'public.identity_signup_admissions','select')
      or has_table_privilege(role_name,'public.identity_signup_admissions','insert')
      or has_table_privilege(role_name,'public.identity_signup_admission_policy','update') then
      raise exception 'admission policy or records are exposed to a runtime role';
    end if;
  end loop;
  if has_function_privilege('anon',hook,'execute')
      or has_function_privilege('authenticated',hook,'execute')
      or has_function_privilege('service_role',hook,'execute')
      or not has_function_privilege('supabase_auth_admin',hook,'execute') then
    raise exception 'provider hook execute grant changed';
  end if;
  set local role supabase_auth_admin;
  if public.identity_before_user_created('{"user":{"email":"new@example.test"}}') <> '{}' then
    raise exception 'unconfigured admission changed the existing path';
  end if;
  reset role;

  insert into public.identity_signup_domains(domain,policy) values ('denied.example.test','deny');
  insert into public.identity_signup_admission_policy(required) values (true);
  insert into public.identity_signup_admissions(email_sha256,starts_at,expires_at)
    select encode(sha256(convert_to(address,'UTF8')),'hex'), now()+start_delta, now()+end_delta
      from (values
        ('approved@example.test',interval '-1 hour',interval '1 hour'),
        ('expired@example.test',interval '-2 hours',interval '-1 hour'),
        ('future@example.test',interval '1 hour',interval '2 hours'),
        ('approved@denied.example.test',interval '-1 hour',interval '1 hour')
      ) fixture(address,start_delta,end_delta);

  set local role supabase_auth_admin;
  if public.identity_before_user_created('{"user":{"email":"Approved@Example.Test"}}') <> '{}' then
    raise exception 'valid normalized admission did not pass';
  end if;
  if (public.identity_before_user_created('{"user":{"email":"new@example.test"}}')->'error'->>'http_code') is distinct from '403'
    or (public.identity_before_user_created('{"user":{"email":"expired@example.test"}}')->'error'->>'http_code') is distinct from '403'
    or (public.identity_before_user_created('{"user":{"email":"future@example.test"}}')->'error'->>'http_code') is distinct from '403'
    or (public.identity_before_user_created('{"user":{}}')->'error'->>'http_code') is distinct from '403' then
    raise exception 'missing, expired, future or inapplicable admission was accepted';
  end if;
  if (public.identity_before_user_created('{"user":{"email":"approved@denied.example.test"}}')->'error'->>'http_code') is distinct from '403' then
    raise exception 'admission bypassed domain policy';
  end if;
  reset role;
  update public.identity_signup_admission_policy set required=false;
  set local role supabase_auth_admin;
  if public.identity_before_user_created('{"user":{"email":"new@example.test"}}') <> '{}' then
    raise exception 'deactivated admission did not restore domain-only behavior';
  end if;
  reset role;
end
$test$;

rollback;
