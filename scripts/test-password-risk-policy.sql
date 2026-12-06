begin;

do $test$
declare
  target constant uuid := '7cfc5f96-47fe-4d74-916b-146d77316dc7';
  other_account constant uuid := 'cc50a34c-444e-4166-a09d-4053e061dfcd';
  bad constant jsonb := jsonb_build_object('user_id',target,'valid',false);
  good constant jsonb := jsonb_build_object('user_id',target,'valid',true);
  attempt jsonb;
begin
  insert into auth.users(id,email) values(target,'password-risk@example.invalid'),(other_account,'other-password-risk@example.invalid');
  if public.identity_password_verification_attempt(bad)->>'decision' <> 'continue'
    or exists(select 1 from public.identity_password_risk_state) then
    raise exception 'disabled policy created state or denied a password';
  end if;
  if has_function_privilege('authenticated','public.identity_password_verification_attempt(jsonb)','execute')
    or has_function_privilege('service_role','public.identity_password_verification_attempt(jsonb)','execute')
    or not has_function_privilege('supabase_auth_admin','public.identity_password_verification_attempt(jsonb)','execute') then
    raise exception 'password hook exposed to an application role';
  end if;
  insert into public.identity_password_risk_policy(failure_window_seconds,lockout_after,lockout_seconds,alert_after)
    values(60,3,30,2);
  if public.identity_password_verification_attempt('{"user_id":"------------------------------------","valid":true}')->>'decision' <> 'reject'
    or public.identity_password_verification_attempt(jsonb_build_object('user_id',target,'valid','true'))->>'decision' <> 'reject' then
    raise exception 'malformed provider input was accepted';
  end if;
  perform public.identity_password_verification_attempt(bad) from generate_series(1,3);
  attempt := public.identity_password_verification_attempt(good);
  if attempt is distinct from '{"decision":"reject","message":"Invalid login credentials","should_logout_user":false}'::jsonb
    or public.identity_password_verification_attempt(jsonb_build_object('user_id',other_account,'valid',true))->>'decision' <> 'continue' then
    raise exception 'lockout failed, disclosed state, revoked sessions or affected another account';
  end if;
  insert into auth.sessions(id,user_id) values(gen_random_uuid(),target),(gen_random_uuid(),target);
  if (select count(*) from public.identity_audit_log where user_id=target and action='account_session_after_password_failures') <> 1
    or public.identity_password_verification_attempt(good)->>'decision' <> 'reject' then
    raise exception 'risk observation duplicated or an alternate session removed password lock';
  end if;
  update public.identity_password_risk_state set locked_until=clock_timestamp()-interval '1 second';
  if public.identity_password_verification_attempt(good)->>'decision' <> 'continue' then
    raise exception 'password did not become eligible after expiry';
  end if;
  insert into auth.sessions(id,user_id) values(gen_random_uuid(),target);
  if exists(select 1 from public.identity_password_risk_state) then
    raise exception 'confirmed session did not clear elapsed risk state';
  end if;
  perform public.identity_password_verification_attempt(bad);
  update public.identity_password_risk_state set window_until=clock_timestamp()-interval '1 second';
  if public.identity_purge_expired_password_risk(1) <> 1 then
    raise exception 'expired risk state was not purged';
  end if;
end;
$test$;

rollback;
