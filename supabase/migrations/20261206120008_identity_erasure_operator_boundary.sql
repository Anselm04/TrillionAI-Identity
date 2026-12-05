begin;

-- The public HTTP service may check for a product erasure hold. It must
-- not be able to release one; the independently controlled operator first
-- verifies the signed product evidence and its matching artifact.
revoke all on function public.identity_record_product_erasure(uuid,text,text)
  from public, anon, authenticated, service_role, supabase_auth_admin;

commit;
