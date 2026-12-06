begin;

do $test$
declare
  customer constant uuid := '89cad3a6-aec6-41cb-b903-ac8cfc1106aa';
  other_customer constant uuid := 'f1f6447e-f69b-4b57-83e2-55f015800bd8';
  login_id uuid := gen_random_uuid();
begin
  insert into auth.users(id,email,email_confirmed_at) values
    (customer,'alias-original@example.invalid',now()),(other_customer,'alias-other@example.invalid',now());
  insert into auth.sessions(id,user_id) values(login_id,customer);
  if has_function_privilege('authenticated','public.identity_resolve_customer_username(text)','execute')
    or has_function_privilege('supabase_auth_admin','public.identity_claim_customer_username(uuid,uuid,text)','execute') then
    raise exception 'username RPC publicly accessible';
  end if;
  if public.identity_claim_customer_username(other_customer,login_id,'sample_alias')
    or not public.identity_claim_customer_username(customer,login_id,'sample_alias')
    or not public.identity_claim_customer_username(customer,login_id,'sample_alias')
    or public.identity_claim_customer_username(customer,login_id,'different_alias') then
    raise exception 'username ownership or immutability invalid';
  end if;
  update auth.users set email='alias-new@example.invalid' where id=customer;
  if public.identity_resolve_customer_username('sample_alias') is distinct from
     jsonb_build_object('user_id',customer,'email','alias-new@example.invalid') then
    raise exception 'username did not use the current verified provider identity';
  end if;
  insert into public.identity_global_roles(user_id, role) values(customer,'admin');
  if public.identity_resolve_customer_username('sample_alias') is not null then
    raise exception 'username lookup did not exclude privileged identity';
  end if;
end;
$test$;

rollback;
