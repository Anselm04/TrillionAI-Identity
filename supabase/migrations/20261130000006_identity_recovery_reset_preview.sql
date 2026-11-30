-- Resolve the approved claimant server-side. The caller gets no mutation rights.
create function public.identity_preview_mfa_recovery_reset(p_actor uuid, p_session uuid, p_case uuid)
returns uuid
language sql stable security definer set search_path = ''
as $preview$
  select c.user_id
  from public.identity_mfa_recovery_cases c
  join public.identity_mfa_recovery_case_approvals a on a.case_id = c.case_id
  join public.identity_global_roles approver on approver.user_id = a.approved_by and approver.role = 'owner'
  join public.identity_global_roles corroborator
    on corroborator.user_id = a.corroborated_by and corroborator.role in ('owner', 'admin')
  where c.case_id = p_case and c.status = 'pending' and c.requested_role <> 'owner'
    and a.approved_by = p_actor and a.approval_session = p_session
    and c.user_id not in (p_actor, a.corroborated_by)
    and a.expires_at > now()
    and public.identity_session_active(p_actor, p_session)
    and not exists (
      select 1 from public.identity_global_roles
      where user_id = c.user_id and role = 'owner'
    )
    and not exists (
      select 1 from public.identity_mfa_recovery_case_reviews
      where case_id = c.case_id and review_outcome = 'insufficient_evidence'
    )
    and 2 = (
      select count(*) from public.identity_mfa_recovery_case_reviews
      where case_id = c.case_id and reviewer_id in (a.approved_by, a.corroborated_by)
        and review_outcome = 'identity_evidence_sighted'
        and reviewed_at >= now() - interval '24 hours'
    )
  order by a.approved_at desc
  limit 1
$preview$;

revoke all on function public.identity_preview_mfa_recovery_reset(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.identity_preview_mfa_recovery_reset(uuid, uuid, uuid) to service_role;
