# TestLab and Identity provider boundary (130)

This read-only compatibility fixture imports TestLab's existing server
authorization module from revision
`9ebf3f01949926a23ebe6a69f3129ff8324349cb`. The module must match the
checked-in source at that revision (blob
`03274e4b8beb5b9e0eaac17ed8112b3bafdb06b5`). No TestLab source or configuration
in its repository is edited. The test independently calls disposable
Supabase Auth; the TestLab mock-provider tests are separate. Inspected the
commercially supported, MIT-licensed provider revision
`de07a71a7245e11076c5cc385afd6cd55b71ef76`, signup role assignment in
`internal/api/signup.go` (`7399723da1b9dc64397089d81a1bcb3d6bb7a12c`)
and token issuance in `internal/tokens/service.go`
(`6cf445cf119011a036cf8e3166329918aa91cceb`), as referenced in AGENTS.md.
No provider code was copied.

Use the [pinned local provider setup](email-change-qualification.md).
Point `TESTLAB_FIXTURE_ROOT` at that exact local TestLab checkout and run
`bash scripts/qualify-email-change-loopback.sh --include-testlab-boundary`.
The fixture provider issues ordinary authenticated-role bearer tokens
for verified synthetic accounts. The actual TestLab authorization module
uses that provider and refuses an ordinary session without the required
MFA and a separate account with no TestLab grant. Real provider-verified
TOTP admits the configured member, for its one granted project and
read permission only.

This is read-only source compatibility across the server authorization
boundary, not a TestLab start-to-finish test. TestLab's committed Flutter
dependency still pins an older Identity commit. The current candidate's
Flutter compatibility, rendered browser, signed devices, configured product
callbacks and real product acceptance remain open. No real product access,
tenancy, provider or infrastructure was changed.
