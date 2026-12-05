begin;

create function public.identity_export_policy_receipt_page(
  p_user uuid, p_session uuid, p_kind text, p_after text, p_limit integer
)
returns jsonb
language plpgsql security definer set search_path = '' set lock_timeout = '3s'
as $export$
begin
  if p_kind is null or p_kind not in ('terms','privacy_notice') or
     p_limit is null or p_limit not between 1 and 200 or
     (p_after is not null and p_after !~ '^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$') then
    return null;
  end if;
  perform 1 from auth.sessions where id=p_session and user_id=p_user
    and (not_after is null or not_after > clock_timestamp()) for share;
  if not found then return null; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'kind', receipt.kind, 'version', receipt.version,
      'document_sha256', receipt.document_sha256, 'recorded_at', receipt.recorded_at
    ) order by receipt.version collate pg_catalog."C"), '[]'::jsonb)
    from (
      select r.kind,r.version,r.document_sha256,r.recorded_at
      from public.identity_policy_receipts r
      where r.user_id=p_user and r.kind=p_kind
        and (p_after is null or r.version collate pg_catalog."C" > p_after collate pg_catalog."C")
      order by r.version collate pg_catalog."C" limit p_limit
    ) receipt
  );
end
$export$;
revoke all on function public.identity_export_policy_receipt_page(uuid,uuid,text,text,integer)
  from public, anon, authenticated, service_role;
grant execute on function public.identity_export_policy_receipt_page(uuid,uuid,text,text,integer) to service_role;
commit;
