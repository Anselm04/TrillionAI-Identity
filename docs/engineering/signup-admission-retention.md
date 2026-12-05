# Expired Identity signup preapprovals (IDs 10, 123)

Invite-only signups and approved waitlist entries can leave an email-derived
identifier in the admission table after it stops authorizing an attempt.
The existing waitlist purge removes expired contact requests, not these
separate admission records. An email hash is not anonymous data.

The database operator can now call
`public.identity_purge_expired_signup_admissions(integer)` for an approved
maintenance run. It returns only a count, defaults to 500, accepts 1–5000,
and leaves active and future approvals untouched. Each batch skips locked
rows and finishes independently; an empty batch is not proof that no
locked expired row remains. The routine does not alter Auth users, signup
configuration, waitlist rows, or audit evidence. No runtime role can call it.
The change adds no scheduled job and applies no policy to existing products.

Reference first: Supabase Auth revision
`de07a71a7245e11076c5cc385afd6cd55b71ef76`, MIT license blob
`56e5196da51c5c380aaf322bba4bc853e8b68805`,
`internal/models/cleanup.go` blob `27d52adc4bd550590b7990d8ef86aad6590e6a35`
uses bounded, skip-locked cleanup of expired records. This SQL applies the
pattern to the existing Identity-owned admission expiry, not to provider rows.
No code was copied.

The disposable PostgreSQL suite checks privileges, batch bounds, expiry at
the boundary, repeat runs, and the real signup hook with active, future,
and expired synthetic approvals. Approved live retention schedules,
backups and product-owned data remain separate.
