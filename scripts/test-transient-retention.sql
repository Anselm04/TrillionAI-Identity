begin;
do $test$
begin
  insert into public.identity_signup_waitlist(email,requested_at,expires_at) values
    ('retention-expired@example.invalid',now()-interval '2 days',now()-interval '1 day'),
    ('retention-active@example.invalid',now()-interval '1 day',now()+interval '1 day');
  if public.identity_apply_transient_retention('signup_waitlist',1)<>0 then
    raise exception 'retention changes data without a policy';
  end if;
  if has_function_privilege('service_role','public.identity_apply_transient_retention(text,integer)','execute') then
    raise exception 'application can invoke retention';
  end if;
  insert into public.identity_transient_retention_policy(dataset,keep_after_expiry_seconds)
    values('signup_waitlist',172800);
  if public.identity_apply_transient_retention('signup_waitlist',1)<>0 then
    raise exception 'operator grace period was ignored';
  end if;
  update public.identity_transient_retention_policy set keep_after_expiry_seconds=0,paused=true;
  if public.identity_apply_transient_retention('signup_waitlist',1)<>0 then
    raise exception 'paused retention still removed data';
  end if;
  update public.identity_transient_retention_policy set paused=false;
  if public.identity_apply_transient_retention('signup_waitlist',1)<>1
    or not exists(select 1 from public.identity_signup_waitlist where email='retention-active@example.invalid')
    or public.identity_apply_transient_retention('audit',1)<>0 then
    raise exception 'retention did not preserve active and excluded data';
  end if;
end;
$test$;
rollback;
