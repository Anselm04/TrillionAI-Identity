# Invite-only signup admission (ID 10)

The optional policy uses the existing Supabase before-user-created hook.
The migration creates no policy or approval rows: current signup behavior
does not change. In an approved operator environment, a trusted database
operator can enable the private admission policy and preapprove exact ASCII
email addresses for bounded time windows. These records are not accessible
to product clients, normal Auth roles, or the application service role.

The gate compares a normalized exact address to a stored SHA-256 digest.
The digest minimizes plain email storage but is still private data; it is
not a secret or a bearer credential. Approval is time-bounded, not a
single-use invitation token. It permits an account creation attempt only.
The provider still verifies ownership of the email. Domain restrictions
also still apply; an approval cannot override a denied domain. No team
membership, roles, credentials or sending rights are granted.

Reference-first: MIT Supabase Auth at `de07a71a7245e11076c5cc385afd6cd55b71ef76`;
`internal/api/signup.go` blob `7399723da1b9dc64397089d81a1bcb3d6bb7a12c`
and `internal/api/external.go` blob `d1ddd9e492505f29e349c7440ebaef54e4bbb702`
invoke the provider hook in account creation. Identity reuses the existing
domain-hook entry point and authorization, not a separate provider or SDK
filter. Baseline `3a8ff98e899cef83ff6a3f946cb0e40c71177dfe`.

`scripts/test-signup-admission.sql` exercises opt-in, disabled policy,
role access, normalized matches, expired or future approvals, and domain
denial. The disposable `--include-signup-admission` harness checks direct
Auth password signup and verifies the approved account through local
mail. No hosted settings were changed. A waitlist submission/review UI
and actual hosted product configuration remain separate, open work.
