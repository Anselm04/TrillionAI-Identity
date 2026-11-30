begin;
insert into auth.users(id) values ('11000000-0000-4000-8000-000000000001');
insert into public.identity_organisations(id,name) values ('21000000-0000-4000-8000-000000000001','OAuth CI');
insert into public.identity_memberships(organisation_id,user_id,role,status) values
('21000000-0000-4000-8000-000000000001','11000000-0000-4000-8000-000000000001','owner','active');
set local role service_role;
do $test$
declare
 actor constant uuid := '11000000-0000-4000-8000-000000000001';
 org constant uuid := '21000000-0000-4000-8000-000000000001';
 other_org constant uuid := '21000000-0000-4000-8000-000000000002';
 client constant uuid := '31000000-0000-4000-8000-000000000001';
 issuer constant text := 'https://project.example/auth/v1';
 registry uuid;
begin
 registry := public.identity_register_client(actor,org,'Test','public',array['https://app.example/callback']);
 if registry is null then raise exception 'registry unavailable'; end if;
 if public.identity_advance_managed_oauth(other_org,registry,issuer,'provision') is not null then raise exception 'cross-tenant reserve'; end if;
 if public.identity_advance_managed_oauth(org,registry,issuer,'provision')->>'oauth_state' is distinct from 'provisioning' then raise exception 'failed reserve'; end if;
 if public.identity_advance_managed_oauth(org,registry,issuer,'provision') is not null then raise exception 'duplicate reserve'; end if;
 if public.identity_revoke_client(actor,org,registry) then raise exception 'legacy revoke bypass'; end if;
 if public.identity_advance_managed_oauth(org,registry,'https://other.example/auth/v1','bind',client) is not null then raise exception 'cross-issuer bind'; end if;
 if public.identity_advance_managed_oauth(org,registry,issuer,'bind',client)->>'oauth_state' is distinct from 'active' then raise exception 'failed bind'; end if;
 if public.identity_advance_managed_oauth(org,registry,issuer,'revoke')->>'oauth_state' is distinct from 'revoking' then raise exception 'failed revoke'; end if;
 if public.identity_advance_managed_oauth(org,registry,issuer,'finish_revoke',gen_random_uuid()) is not null then raise exception 'wrong client completion'; end if;
 if public.identity_advance_managed_oauth(org,registry,issuer,'finish_revoke',client)->>'oauth_state' is distinct from 'revoked' then raise exception 'failed revocation'; end if;
 if (select count(*) from public.identity_audit_log where action like 'developer_oauth_%') <> 4 then raise exception 'missing audit events'; end if;
end;
$test$;
reset role;
do $test$
begin
 if has_function_privilege('authenticated','public.identity_advance_managed_oauth(uuid,uuid,text,text,uuid)','EXECUTE') then
   raise exception 'unprivileged manipulation';
 end if;
end;
$test$;
rollback;
