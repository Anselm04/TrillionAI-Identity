begin;
do $test$
declare
  customer constant uuid := '103bfdc1-e091-44f1-9aac-ce137532ea8c';
  other constant uuid := 'a7a52ce7-ce52-4a46-bbf5-b3ca8251113c';
  session_id uuid := gen_random_uuid();
  wrong_session uuid := gen_random_uuid();
  public_key constant text := repeat('A',43);
  challenge uuid;
  device uuid;
begin
  insert into auth.users(id,email) values(customer,'trusted-test@example.invalid'),(other,'trusted-other@example.invalid');
  insert into auth.sessions(id,user_id) values(session_id,customer),(wrong_session,other);
  if has_function_privilege('authenticated','public.identity_complete_trusted_device(uuid,uuid,uuid,integer)','execute') then
    raise exception 'untrusted app client can complete a database proof';
  end if;
  challenge:=public.identity_request_trusted_device(customer,session_id,null,public_key);
  if challenge is null or public.identity_read_trusted_device_challenge(customer,wrong_session,challenge) is not null
    or public.identity_complete_trusted_device(other,wrong_session,challenge,3600) is not null then
    raise exception 'device proof crossed account or session';
  end if;
  device:=public.identity_complete_trusted_device(customer,session_id,challenge,3600);
  if device is null or public.identity_complete_trusted_device(customer,session_id,challenge,3600) is not null
     or public.identity_request_trusted_device(other,wrong_session,device,null) is not null then
    raise exception 'device enrollment failed or proof replay was permitted';
  end if;
  challenge:=public.identity_request_trusted_device(customer,session_id,device,null);
  if challenge is null or not public.identity_revoke_trusted_device(customer,session_id,device)
    or public.identity_complete_trusted_device(customer,session_id,challenge,3600) is not null then
    raise exception 'revoked trusted device accepted a challenge';
  end if;
end;
$test$;
rollback;
