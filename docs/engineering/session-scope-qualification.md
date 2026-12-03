# Scoped sign-out qualification (requirements 44 and 46)

On 3 December 2026, exercised Identity's existing web SDK sign-out against
unmodified disposable Supabase Auth `de07a71a7245e11076c5cc385afd6cd55b71ef76` (MIT;
commercial reference in AGENTS.md) on Identity base `7a38a9febf59b3a8b663efc25e82be93e65c5f32`.
Reviewed provider `internal/api/logout.go` blob
`310b7c0d60688fff3d62ca73b2c71b616c88b882` and session store
`internal/models/sessions.go` blob `73211613e5be4436fa4ab8b2fb690f19021f8f60`.
No runtime or provider code changed.

- Local sign-out cleared the calling client's session and prevented that
  session from refreshing. Two other sessions for the same account and a
  separate account still refreshed normally.
- Sign-out of other sessions then prevented another session of the first
  account from refreshing. The calling session and the separate account
  still refreshed normally.

These assertions contact the real local provider to refresh sessions;
checking cached SDK state alone would not prove revocation. Use the
[pinned local setup](email-change-qualification.md) and
`bash scripts/qualify-email-change-loopback.sh --include-session-scopes`.
Only new synthetic principals and ephemeral in-memory sessions are used.
This does not qualify already-issued JWT lifetime, the Identity API's
session-inventory endpoint, hosted devices or product-specific access.
