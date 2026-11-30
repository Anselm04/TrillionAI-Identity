create table public.identity_product_mapping_imports (
  product text not null check (product ~ '^[a-z][a-z0-9_-]{0,62}$'),
  batch_id uuid not null,
  evidence_sha256 text not null check (evidence_sha256 ~ '^[a-f0-9]{64}$'),
  account_count integer not null check (account_count between 1 and 1000),
  imported_at timestamptz not null default now(),
  primary key (product, batch_id)
);
alter table public.identity_product_mapping_imports enable row level security;
revoke all on public.identity_product_mapping_imports from public, anon, authenticated, service_role;
grant select on public.identity_product_mapping_imports to service_role;

create function public.identity_import_product_account_mapping(
  p_product text, p_batch uuid, p_evidence_sha256 text, p_users uuid[]
)
returns boolean language plpgsql security definer set search_path = '' as $fn$
begin
  if p_product is null or p_product !~ '^[a-z][a-z0-9_-]{0,62}$' or p_batch is null
    or p_evidence_sha256 is null or p_evidence_sha256 !~ '^[a-f0-9]{64}$'
    or coalesce(cardinality(p_users),0) not between 1 and 1000
    or (select count(distinct id) from unnest(p_users) as ids(id)) <> cardinality(p_users)
  then return false; end if;
  insert into public.identity_product_mapping_imports(product,batch_id,evidence_sha256,account_count)
    values(p_product,p_batch,p_evidence_sha256,cardinality(p_users))
    on conflict (product,batch_id) do nothing;
  if not found then
    return exists(select 1 from public.identity_product_mapping_imports
      where product=p_product and batch_id=p_batch and evidence_sha256=p_evidence_sha256
        and account_count=cardinality(p_users));
  end if;
  -- Sort UUIDs so overlapping batches acquire locks in the same order.
  insert into public.identity_product_erasure_dependencies(user_id,product)
    select id,p_product from unnest(p_users) as ids(id) order by id
    on conflict (user_id,product) do nothing;
  insert into public.identity_audit_log(action) values ('product_account_mapping_imported');
  return true;
end;
$fn$;
revoke all on function public.identity_import_product_account_mapping(text,uuid,text,uuid[])
  from public, anon, authenticated, service_role;
grant execute on function public.identity_import_product_account_mapping(text,uuid,text,uuid[]) to service_role;
