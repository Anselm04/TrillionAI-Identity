begin;

-- Product mappings are verified and imported by the independently
-- controlled evidence operator, never directly by the application runtime.
revoke all on function public.identity_import_product_account_mapping(text,uuid,text,uuid[])
  from public, anon, authenticated, service_role, supabase_auth_admin;
revoke insert on public.identity_product_erasure_dependencies
  from public, anon, authenticated, service_role, supabase_auth_admin;

commit;
