# Backup authenticator qualification (requirements 65, 69 and 71)

On 3 December 2026, replayed the existing Identity web MFA SDK at
`40cdb96d99d65c8429695fa38e72d33bcb74a076` against unmodified Supabase Auth
`de07a71a7245e11076c5cc385afd6cd55b71ef76` (MIT; commercial reference
recorded in AGENTS.md) with PostgreSQL `16.16`, Mailpit `1.34.1`, and Node
`22.23.5`. Used a new synthetic account and a disposable loopback database.

Reviewed upstream `internal/api/mfa.go` blob
`ff1264c21aed0d227227ed72fc86e4b3c998f87d` for verified-factor enrollment
and removal guards and TOTP verification; `internal/models/factor.go` blob
`faa35c936d97fbb90b171d5f63c05d19d655461a` for factor state. The test-only
authenticator follows the provider's TOTP configuration. No provider or
production logic was copied or changed.

- Enrolled and verified distinct primary and backup factors on the same
  account. Fresh password sign-in to that account was only AAL1.
- At AAL1, the provider rejected enrolling another factor or removing the
  verified primary. Only the two verified factors were present.
- A fresh challenge using the backup alone promoted the same account to
  AAL2. Removing the primary after that challenge left the backup verified.

Replay with the [pinned disposable setup](email-change-qualification.md)
and `bash scripts/qualify-email-change-loopback.sh --include-backup-totp`.
The in-memory mock authenticators use only provider-generated secrets for the
synthetic account; output contains no secrets, identifiers or codes. The
original email-change cases run in the same replay. The optional test may
wait for one new authenticator window so that backup use is not a reuse of
its enrollment code. This run exercises the web SDK and Auth, not rendered
browser screens, hosted provider settings or signed devices.

This is **not** all-factor-loss recovery or evidence of independent owner
custody. At this provider revision, the admin factor routes in
`internal/api/api.go` (blob `2c3541526509817525723ffb6a90f37f05d3ba5c`)
list, update or delete; the implementation in `internal/api/admin.go`
(blob `b141ebee71ac438c46e4f8847f311701e497a13f`) does not atomically
replace a verified TOTP factor. Do not remove the last owner factor to
make password-only enrollment possible. The independent recovery pathway
remains inactive until a safe replacement mechanism and real approved
custody and enrollment can be evidenced.

## Provider code capability versus Identity policy (68)

The pinned Supabase Auth version has optional provider recovery-code endpoints.
`internal/api/recovery_codes.go` (MIT, blob
`e1b647b5a22846c9f45c845b4e86de75c0e73b20`) separates code verification from
TOTP. Its configuration in `internal/conf/configuration.go`
(blob `b03468c98456022fdfa0127b476b1051377cce9b`) defaults enrollment and
verification to disabled. This supersedes earlier wording that the provider
could not issue recovery codes at all.

The current Identity clients do not offer codes; their supported backup is a
separately verified authenticator. The existing disposable backup test now
checks that code enrollment stays denied by the pinned default even after a
successful authenticator step-up. An independent offline API check verifies
that AAL2 carrying only recovery-code proof is not accepted in place of the
fresh TOTP required for a privileged action. It does not issue recovery codes
or attempt a privileged provider recovery.

No upstream feature was enabled, no governance or operator permissions have
changed, and deployed provider configuration was not inspected. In particular,
this evidence does not fill the independent owner-all-factors-lost requirement.
