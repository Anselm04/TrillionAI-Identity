begin;

-- Point-in-time operator diagnosis only. This does not release a hold,
-- approve a challenge, extend a window, or reveal provider identifiers.
create function public.identity_owner_replacement_status(
  p_owner uuid, p_challenge uuid, p_issuer text
)
returns text
language sql stable security invoker set search_path = ''
as $status$
  select case
    when e.revoked_at is not null or g.user_id is null
      then 'incident_hold'
    when s.id is null or s.oauth_client_id is not null
      or (s.not_after is not null and s.not_after <= statement_timestamp())
      then 'incident_hold'
    when s.aal::text = 'aal2' and f.id is not null
      then 'verified_factor_pending_completion'
    when coalesce(s.aal::text, 'aal1') <> 'aal1'
      then 'incident_hold'
    when r.until_at <= statement_timestamp()
      then 'expired_same_session_only'
    else 'waiting_for_verification'
  end
  from public.identity_owner_replacements r
  join public.identity_owner_recovery_challenges c
    on c.id = r.challenge_id and c.owner_user_id = r.owner_user_id
  join public.identity_owner_recovery_enrollments e
    on e.id = c.enrollment_id and e.owner_user_id = r.owner_user_id
  left join public.identity_global_roles g on g.user_id = r.owner_user_id and g.role = 'owner'
  left join auth.sessions s on s.id = r.session_id and s.user_id = r.owner_user_id
  left join auth.mfa_factors f on f.id = s.factor_id and f.user_id = r.owner_user_id
    and f.factor_type = 'totp' and f.status = 'verified'
  where r.owner_user_id = p_owner and r.challenge_id = p_challenge and c.issuer = p_issuer
$status$;

revoke all on function public.identity_owner_replacement_status(uuid,uuid,text)
  from public, anon, authenticated, service_role, supabase_auth_admin;

commit;
