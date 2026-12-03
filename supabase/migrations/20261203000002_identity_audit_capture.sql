begin;

-- Database operator only; never exposed to application roles. IDs encode
-- allocation order, not commit order. Capture must see no in-flight writer.
create function public.identity_capture_audit_page(p_after_id bigint, p_limit integer)
returns table(id text, action text, created_at timestamptz, actor_id uuid, subject_id uuid)
language plpgsql volatile security invoker set search_path = ''
as $capture$
begin
  if p_after_id is null or p_after_id < 0 or p_limit is null or p_limit not between 1 and 1000 then
    raise exception using errcode = '22023', message = 'invalid audit capture boundary';
  end if;
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed'
     or exists (
       select 1 from pg_catalog.pg_locks l
       where l.pid = pg_catalog.pg_backend_pid()
         and l.relation = 'public.identity_audit_log'::pg_catalog.regclass
         and l.database = (select d.oid from pg_catalog.pg_database d where d.datname = pg_catalog.current_database())
         and l.mode in ('RowExclusiveLock', 'ShareRowExclusiveLock', 'ExclusiveLock', 'AccessExclusiveLock')
         and l.granted
     ) then
    raise exception using errcode = '25001', message = 'audit capture requires a separate read committed transaction';
  end if;

  -- Do not queue behind writers. SQLSTATE 55P03 means no page was captured
  -- and the caller must retain its prior verified cursor.
  lock table public.identity_audit_log in share mode nowait;
  if not exists (
    select 1 from pg_catalog.pg_sequence s
    where s.seqrelid = 'public.identity_audit_log_id_seq'::pg_catalog.regclass
      and s.seqcache = 1 and s.seqincrement = 1 and not s.seqcycle
  ) then
    raise exception using errcode = '55000', message = 'unsafe audit identity sequence configuration';
  end if;
  return query
    select l.id::text, l.action, l.created_at, l.user_id, l.subject_user_id
    from public.identity_audit_log l
    where l.id > p_after_id
    order by l.id
    limit p_limit;
end
$capture$;

revoke all on function public.identity_capture_audit_page(bigint, integer)
  from public, anon, authenticated, service_role, supabase_auth_admin;
comment on function public.identity_capture_audit_page(bigint, integer) is
  'Database operator only; capture one committed ordered page before independently witnessing it.';

commit;
