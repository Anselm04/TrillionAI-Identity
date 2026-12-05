begin;

do $test$
declare
  role_name text;
  expiry timestamptz;
  purged integer;
begin
  foreach role_name in array array['anon','authenticated','service_role','supabase_auth_admin'] loop
    if has_table_privilege(role_name,'public.identity_signup_waitlist','select')
      or has_table_privilege(role_name,'public.identity_signup_waitlist','insert')
      or has_table_privilege(role_name,'public.identity_signup_waitlist_policy','update') then
      raise exception 'runtime roles can access or change private waitlist state';
    end if;
  end loop;
  if has_function_privilege('anon','public.identity_request_signup_waitlist(text)','execute')
    or has_function_privilege('authenticated','public.identity_request_signup_waitlist(text)','execute')
    or has_function_privilege('supabase_auth_admin','public.identity_request_signup_waitlist(text)','execute')
    or not has_function_privilege('service_role','public.identity_request_signup_waitlist(text)','execute')
    or has_function_privilege('service_role','public.identity_purge_expired_signup_waitlist(integer)','execute') then
    raise exception 'unexpected waitlist intake grants';
  end if;
  set local role service_role;
  perform public.identity_request_signup_waitlist('request@example.test');
  reset role;
  if exists (select 1 from public.identity_signup_waitlist) then
    raise exception 'unconfigured waitlist collected a request';
  end if;

  insert into public.identity_signup_waitlist_policy(enabled) values (true);
  set local role service_role;
  perform public.identity_request_signup_waitlist('request@example.test');
  reset role;
  if exists (select 1 from public.identity_signup_waitlist) then
    raise exception 'waitlist intake was enabled without invite-only admission';
  end if;

  insert into public.identity_signup_admission_policy(required) values (true);
  set local role service_role;
  perform public.identity_request_signup_waitlist(' Request@Example.Test ');
  perform public.identity_request_signup_waitlist('request@example.test');
  perform public.identity_request_signup_waitlist('not-an-email');
  reset role;

  select expires_at into expiry from public.identity_signup_waitlist where email='request@example.test';
  if expiry is null or (select count(*) from public.identity_signup_waitlist) <> 1
      or expiry > statement_timestamp() + interval '720 hours' then
    raise exception 'waitlist normalization, deduplication or expiry failed';
  end if;
  -- Active duplicates do not renew a retention window.
  update public.identity_signup_waitlist set requested_at=now()-interval '2 hours',
    expires_at=now()+interval '2 hours' where email='request@example.test';
  select expires_at into expiry from public.identity_signup_waitlist where email='request@example.test';
  set local role service_role;
  perform public.identity_request_signup_waitlist('request@example.test');
  reset role;
  if (select expires_at from public.identity_signup_waitlist where email='request@example.test')
      is distinct from expiry then
    raise exception 'duplicate extended the retention window';
  end if;

  insert into public.identity_signup_waitlist(email,requested_at,expires_at)
    values ('expired@example.test',now()-interval '2 hours',now()-interval '1 hour'),
           ('rejoin@example.test',now()-interval '2 hours',now()-interval '1 hour');
  set local role service_role;
  perform public.identity_request_signup_waitlist('rejoin@example.test');
  reset role;
  -- Check the mutation and the subsequent read in separate commands.
  purged := public.identity_purge_expired_signup_waitlist(1);
  if purged <> 1 then
    raise exception 'unexpected expired waitlist purge count: %', purged;
  end if;
  if exists (select 1 from public.identity_signup_waitlist where email='expired@example.test') then
    raise exception 'expired record survived purge';
  end if;
  if not exists (select 1 from public.identity_signup_waitlist
      where email='rejoin@example.test' and expires_at > statement_timestamp()) then
    raise exception 'deliberate rejoin did not restart the expired request';
  end if;

  if exists (select 1 from public.identity_signup_admissions) then
    raise exception 'waitlist request incorrectly granted signup admission';
  end if;
end
$test$;

rollback;
