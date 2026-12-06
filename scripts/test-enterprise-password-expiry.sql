begin;
do $test$
declare
  customer constant uuid := '09dbbab3-996a-4a55-a2c8-cb19c57fb738';
  login_id uuid := gen_random_uuid();
  good constant jsonb := jsonb_build_object('user_id',customer,'valid',true);
begin
  insert into auth.users(id,email) values(customer,'enterprise-expiry@example.invalid');
  insert into auth.sessions(id,user_id) values(login_id,customer);
  if not public.identity_session_active(customer,login_id) then raise exception 'unconfigured expiry blocked access'; end if;
  insert into public.identity_enterprise_password_expiry(user_id,max_age_seconds,changed_at)
    values(customer,60,now()-interval '61 seconds');
  if public.identity_session_active(customer,login_id)
    or public.identity_password_verification_attempt(good)->>'decision'<>'reject' then
    raise exception 'expired credential retained API access or new password sign-in';
  end if;
  if has_table_privilege('service_role','public.identity_enterprise_password_expiry','update') then
    raise exception 'application role can extend password age';
  end if;
  insert into auth.audit_log_entries(payload) values
    (jsonb_build_object('action','login','actor_id',customer,'actor_via_sso',false));
  if public.identity_session_active(customer,login_id) then raise exception 'login alone renewed password age'; end if;
  insert into auth.audit_log_entries(payload) values
    (jsonb_build_object('action','user_updated_password','actor_id',customer,'actor_via_sso',false));
  if not public.identity_session_active(customer,login_id)
    or public.identity_password_verification_attempt(good)->>'decision'<>'continue' then
    raise exception 'committed provider password change did not restore eligibility';
  end if;
end;
$test$;
rollback;
