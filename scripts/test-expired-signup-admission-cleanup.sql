begin;

insert into public.identity_signup_admission_policy(required) values (true);
insert into public.identity_signup_admissions(email_sha256, starts_at, expires_at)
select encode(sha256(convert_to(email, 'UTF8')), 'hex'), now()+start_offset, now()+end_offset
from (values
  ('oldest@example.test', interval '-6 hours', interval '-5 hours'),
  ('boundary@example.test', interval '-2 hours', interval '0'),
  ('active@example.test', interval '-2 hours', interval '1 hour'),
  ('future@example.test', interval '1 hour', interval '2 hours')
) as admission(email, start_offset, end_offset);

do $test$
declare
  role_name text;
  bound integer;
begin
  foreach role_name in array array['anon','authenticated','service_role','supabase_auth_admin'] loop
    if has_function_privilege(role_name,'public.identity_purge_expired_signup_admissions(integer)','execute') then
      raise exception 'runtime role % can purge signup approvals', role_name;
    end if;
  end loop;

  foreach bound in array array[null::integer,0,-1,5001] loop
    begin
      perform public.identity_purge_expired_signup_admissions(bound);
      raise exception 'invalid purge bound accepted';
    exception when invalid_parameter_value then
      null;
    end;
  end loop;

  if public.identity_purge_expired_signup_admissions(1) <> 1 then
    raise exception 'unexpected count for limited purge';
  end if;
  if exists (select 1 from public.identity_signup_admissions
      where email_sha256=encode(sha256(convert_to('oldest@example.test','UTF8')),'hex'))
    or (select count(*) from public.identity_signup_admissions) <> 3 then
    raise exception 'purge did not remove only the oldest eligible approval';
  end if;
  if public.identity_purge_expired_signup_admissions() <> 1 then
    raise exception 'expired boundary row did not purge';
  end if;
  if public.identity_purge_expired_signup_admissions() <> 0 then
    raise exception 'empty retry was not safe';
  end if;
  if (select count(*) from public.identity_signup_admissions) <> 2 then
    raise exception 'empty retry was not safe, or unexpired approval was removed';
  end if;
end
$test$;

set local role supabase_auth_admin;
do $hook$
begin
  if public.identity_before_user_created('{"user":{"email":"active@example.test"}}') <> '{}'::jsonb
    or not (public.identity_before_user_created('{"user":{"email":"future@example.test"}}') ? 'error')
    or not (public.identity_before_user_created('{"user":{"email":"oldest@example.test"}}') ? 'error') then
    raise exception 'Auth admission behavior changed after cleanup';
  end if;
end
$hook$;
reset role;

rollback;
