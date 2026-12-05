begin;

-- One statement snapshot for both the current catalogue and this user only.
create function public.identity_list_current_policy_receipts(p_user uuid, p_session uuid)
returns jsonb
language plpgsql security definer set search_path = '' set lock_timeout = '3s'
as $status$
begin
  perform 1 from auth.sessions where id=p_session and user_id=p_user
    and (not_after is null or not_after > clock_timestamp()) for share;
  if not found then return null; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'kind', doc.kind, 'version', doc.version, 'document_sha256', doc.document_sha256,
      'recorded_at', receipt.recorded_at
    ) order by doc.kind), '[]'::jsonb)
    from public.identity_policy_documents doc
    left join public.identity_policy_receipts receipt on receipt.user_id=p_user
      and receipt.kind=doc.kind and receipt.version=doc.version and receipt.document_sha256=doc.document_sha256
    where doc.is_current
  );
end
$status$;
revoke all on function public.identity_list_current_policy_receipts(uuid,uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.identity_list_current_policy_receipts(uuid,uuid) to service_role;

commit;
