\set ON_ERROR_STOP on
begin;
insert into auth.users(id) values ('77777777-7777-4777-8777-777777777711');
insert into auth.sessions(id,user_id) values
 ('77777777-7777-4777-8777-777777777722','77777777-7777-4777-8777-777777777711');

set local role service_role;
do $test$
begin
  if has_function_privilege('anon','public.identity_confirm_no_sessions(uuid)','execute')
     or has_function_privilege('authenticated','public.identity_confirm_no_sessions(uuid)','execute') then
    raise exception 'confirmation must not be public';
  end if;
  if public.identity_confirm_no_sessions('77777777-7777-4777-8777-777777777711') is distinct from false
     or public.identity_confirm_no_sessions('77777777-7777-4777-8777-777777777799') is distinct from false
     or public.identity_confirm_no_sessions(null) is distinct from false then
    raise exception 'confirmation reported absence without sufficient evidence';
  end if;
end
$test$;
reset role;

delete from auth.sessions where id='77777777-7777-4777-8777-777777777722';
set local role service_role;
do $test$
begin
  if public.identity_confirm_no_sessions('77777777-7777-4777-8777-777777777711') is distinct from true then
    raise exception 'existing account with no remaining sessions was not confirmed';
  end if;
  raise notice 'PASS: password-change session confirmation is exact, read-only and service-role-only';
end
$test$;
rollback;
