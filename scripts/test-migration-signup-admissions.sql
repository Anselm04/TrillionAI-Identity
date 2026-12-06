begin;
do $test$
declare
  batch constant uuid := '89ca9bfc-c5bb-495e-9b9a-68a6486e15a3';
  expires constant timestamptz := now()+interval '1 hour';
  addresses constant text[] := array[repeat('b',64),repeat('c',64)];
begin
  if has_function_privilege('service_role',
    'public.identity_record_migration_signup_admissions(uuid,text,text,text[],timestamptz)','execute') then
    raise exception 'application role can approve bulk migration';
  end if;
  insert into public.identity_signup_admission_policy(singleton,required) values(true,true)
    on conflict(singleton) do update set required=true;
  if not public.identity_record_migration_signup_admissions(batch,'fixture-src',repeat('a',64),addresses,expires) then
    raise exception 'authorized mapping did not produce admissions';
  end if;
  if not public.identity_record_migration_signup_admissions(batch,'fixture-src',repeat('a',64),addresses,expires)
    or public.identity_record_migration_signup_admissions(batch,'fixture-src',repeat('d',64),addresses,expires)
    or (select count(*) from public.identity_signup_admissions where email_sha256=any(addresses))<>2 then
    raise exception 'signup batch retry or evidence binding failed';
  end if;
  begin
    perform public.identity_record_migration_signup_admissions(gen_random_uuid(),'fixture-src',repeat('d',64),
      array[repeat('b',64),repeat('e',64)],expires);
    raise exception 'overlapping batch was accepted';
  exception when unique_violation then null;
  end;
  if exists(select 1 from public.identity_signup_admissions where email_sha256=repeat('e',64)) then
    raise exception 'failed batch inserted a partial admission';
  end if;
end;
$test$;
rollback;
