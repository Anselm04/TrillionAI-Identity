-- Inspect provenance and restrictive catalog metadata without printing
-- account rows, verifiers, credentials, or other archived values.
do $check$
begin
  if (select count(*) from public.identity_profiles p join auth.users u on u.id=p.user_id
      where p.display_name in ('Database Restore Fixture 1','Database Restore Fixture 2')
        and u.email_confirmed_at is not null
        and exists (select from auth.identities i where i.user_id=u.id and i.provider='email')) <> 2 then
    raise exception 'Confirmed account and profile bindings were not restored';
  end if;
  if not exists (
    select from public.identity_global_roles r join public.identity_profiles p on p.user_id=r.user_id
    where r.role='owner' and p.display_name='Database Restore Fixture 1'
  ) then
    raise exception 'Owner binding was not restored';
  end if;
  if (
    select count(*) from pg_constraint
    where conrelid in ('public.identity_global_roles'::regclass, 'public.identity_profiles'::regclass)
      and confrelid='auth.users'::regclass and contype='f' and convalidated and confdeltype='c'
  ) <> 2 then
    raise exception 'Validated account references were not restored';
  end if;
  if (
    select count(*) from pg_class where oid in
      ('public.identity_global_roles'::regclass, 'public.identity_profiles'::regclass)
      and relrowsecurity
  ) <> 2 then
    raise exception 'Row-level security was not restored';
  end if;
  if not exists (
    select from pg_index
    where indexrelid='public.identity_one_owner'::regclass and indisunique and indisvalid
  ) or not has_table_privilege('service_role','public.identity_profiles','SELECT')
    or not has_table_privilege('service_role','public.identity_global_roles','SELECT') then
    raise exception 'Owner uniqueness or service-role access was not restored';
  end if;
  if exists (
    select from unnest(array['anon','authenticated']) as role_name
    cross join unnest(array['public.identity_profiles','public.identity_global_roles']) as relation_name
    where has_table_privilege(role_name, relation_name, 'SELECT,INSERT,UPDATE,DELETE')
  ) then
    raise exception 'Client database privileges changed during restore';
  end if;
end;
$check$;
