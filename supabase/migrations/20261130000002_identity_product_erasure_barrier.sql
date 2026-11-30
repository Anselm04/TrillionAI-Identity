-- A registered product dependency blocks hard deletion even if a caller
-- skips the API preflight. Product systems remain responsible for erasure.
create table public.identity_product_erasure_dependencies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  product text not null check (product ~ '^[a-z][a-z0-9_-]{0,62}$'),
  unique (user_id, product)
);
alter table public.identity_product_erasure_dependencies enable row level security;
revoke all on public.identity_product_erasure_dependencies from public, anon, authenticated, service_role;
grant select, insert on public.identity_product_erasure_dependencies to service_role;

-- Retain an opaque operation ID and evidence digest. No account identifier
-- or product data is retained after the dependency is released.
create table public.identity_product_erasure_receipts (
  dependency_id uuid primary key,
  product text not null check (product ~ '^[a-z][a-z0-9_-]{0,62}$'),
  evidence_sha256 text not null check (evidence_sha256 ~ '^[a-f0-9]{64}$'),
  recorded_at timestamptz not null default now()
);
alter table public.identity_product_erasure_receipts enable row level security;
revoke all on public.identity_product_erasure_receipts from public, anon, authenticated, service_role;
grant select on public.identity_product_erasure_receipts to service_role;

create function public.identity_has_product_erasure_dependencies(p_user uuid)
returns boolean language sql stable security invoker set search_path = '' as $fn$
 select exists(select 1 from public.identity_product_erasure_dependencies where user_id = p_user);
$fn$;

-- Only trusted server-side product service operators may record a verified
-- receipt. The account-facing API cannot supply or release dependencies.
create function public.identity_record_product_erasure(
  p_dependency uuid, p_product text, p_evidence_sha256 text
)
returns boolean language plpgsql security definer set search_path = '' as $fn$
begin
  delete from public.identity_product_erasure_dependencies
   where id = p_dependency and product = p_product;
  if found then
    insert into public.identity_product_erasure_receipts(dependency_id, product, evidence_sha256)
      values (p_dependency, p_product, p_evidence_sha256);
    insert into public.identity_audit_log(action) values ('product_erasure_receipt_recorded');
    return true;
  end if;
  -- An identical receipt can be safely replayed after a transport failure.
  return exists (
    select 1 from public.identity_product_erasure_receipts
     where dependency_id = p_dependency and product = p_product
       and evidence_sha256 = p_evidence_sha256
  );
end;
$fn$;
revoke all on function public.identity_has_product_erasure_dependencies(uuid),
  public.identity_record_product_erasure(uuid,text,text) from public, anon, authenticated, service_role;
grant execute on function public.identity_has_product_erasure_dependencies(uuid),
  public.identity_record_product_erasure(uuid,text,text) to service_role;
