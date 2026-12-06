begin;
do $test$
declare
 child constant uuid := 'a8600000-0000-4000-8000-000000000001';
 adult constant uuid := 'a8600000-0000-4000-8000-000000000002';
 cs constant uuid := 'a8700000-0000-4000-8000-000000000001';
 ads constant uuid := 'a8700000-0000-4000-8000-000000000002';
begin
 insert into auth.users(id,email) values(child,'child-product@example.invalid'),(adult,'adult-product@example.invalid');
 insert into public.identity_account_eligibility_policy(policy_version,allow_minors) values('product-test',true);
 insert into public.identity_account_eligibility_decisions(policy_version,email_sha256,evidence_sha256,classification,guardian_evidence_sha256,account_id,valid_until)
 values('product-test',repeat('a',64),repeat('b',64),'minor',repeat('c',64),child,now()+interval '1 hour'),
 ('product-test',repeat('d',64),repeat('e',64),'adult',null,adult,now()+interval '1 hour');
 insert into auth.sessions(id,user_id) values(cs,child),(ads,adult);
 if public.identity_product_eligibility_allowed(child,cs,'fixture','learn') then raise exception 'missing policy granted access'; end if;
 insert into public.identity_child_product_policy(product,capability,policy_version,allow_minors)
 values('fixture','learn','product-test',true),('fixture','purchase','product-test',false);
 if not public.identity_product_eligibility_allowed(child,cs,'fixture','learn')
 or public.identity_product_eligibility_allowed(child,cs,'fixture','purchase')
 or not public.identity_product_eligibility_allowed(adult,ads,'fixture','purchase')
 or public.identity_product_eligibility_allowed(child,ads,'fixture','learn')
 or public.identity_product_eligibility_allowed(child,cs,'other','learn')
 then raise exception 'incorrect capability or session scope'; end if;
 update public.identity_account_eligibility_decisions set revoked_at=now() where account_id=child;
 if public.identity_product_eligibility_allowed(child,cs,'fixture','learn') then raise exception 'revoked consent granted access'; end if;
 if has_function_privilege('authenticated','public.identity_product_eligibility_allowed(uuid,uuid,text,text)','execute')
 or has_table_privilege('service_role','public.identity_child_product_policy','insert')
 then raise exception 'policy boundary exposed'; end if;
end;
$test$;
rollback;
