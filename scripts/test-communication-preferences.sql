-- Disposable PostgreSQL only.
begin;
insert into auth.users(id) values
 ('75100000-0000-4000-8000-000000000001'),
 ('75100000-0000-4000-8000-000000000002');
insert into auth.sessions (id, user_id, not_after) values
 ('75100000-0000-4000-8001-000000000001','75100000-0000-4000-8000-000000000001',null),
 ('75100000-0000-4000-8001-000000000002','75100000-0000-4000-8000-000000000002',now()-interval '1 day');

do $test$
declare
  first_user constant uuid := '75100000-0000-4000-8000-000000000001';
  second_user constant uuid := '75100000-0000-4000-8000-000000000002';
  current_session constant uuid := '75100000-0000-4000-8001-000000000001';
  expired_session constant uuid := '75100000-0000-4000-8001-000000000002';
  proc constant text := 'public.identity_set_communication_preferences(uuid,uuid,boolean)';
  preference_table constant text := 'public.identity_communication_preferences';
begin
  if has_function_privilege('anon', proc, 'execute')
     or has_function_privilege('authenticated', proc, 'execute')
     or not has_function_privilege('service_role', proc, 'execute')
     or has_table_privilege('authenticated', preference_table, 'select')
     or has_table_privilege('service_role', preference_table, 'insert') then
    raise exception 'preference privileges are wider than intended';
  end if;
  if exists(select 1 from public.identity_communication_preferences where user_id in (first_user,second_user))
     or public.identity_set_communication_preferences(second_user,current_session,true) is not null
     or public.identity_set_communication_preferences(second_user,expired_session,true) is not null then
    raise exception 'preference default, subject or session boundaries failed';
  end if;
  if public.identity_set_communication_preferences(first_user,current_session,true) is distinct from true
     or public.identity_set_communication_preferences(first_user,current_session,true) is distinct from true then
    raise exception 'explicit opt-in or repeat confirmation failed';
  end if;
  if (select count(*) from public.identity_audit_log where user_id=first_user and action='optional_email_updates_enabled') <> 1
     or exists (select 1 from public.identity_communication_preferences where user_id=second_user) then
    raise exception 'repeat produced extra audit or altered another account';
  end if;
  if public.identity_set_communication_preferences(first_user,current_session,false) is distinct from false then
    raise exception 'explicit opt-out failed';
  end if;

  -- A forced audit refusal must leave the stored preference off.
  alter table public.identity_audit_log add constraint comms_fixture_reject_opt_in
    check (action <> 'optional_email_updates_enabled') not valid;
  begin
    perform public.identity_set_communication_preferences(first_user,current_session,true);
    raise exception 'mutation did not fail on audit constraint';
  exception when check_violation then null;
  end;
  if (select optional_email_updates from public.identity_communication_preferences where user_id=first_user) is distinct from false
     or (select count(*) from public.identity_audit_log where user_id=first_user and action='optional_email_updates_disabled') <> 1 then
    raise exception 'audit failure did not roll back the change';
  end if;
  delete from auth.sessions where id=current_session;
  if public.identity_set_communication_preferences(first_user,current_session,true) is not null then
    raise exception 'revoked session still accepted';
  end if;
  delete from auth.users where id=first_user;
  if exists(select 1 from public.identity_communication_preferences where user_id=first_user) then
    raise exception 'preference not removed when account deleted';
  end if;
end
$test$;
rollback;
