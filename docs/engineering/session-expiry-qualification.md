# Provider session expiry (38)

Reference: pinned Supabase Auth MIT revision
`de07a71a7245e11076c5cc385afd6cd55b71ef76`
(license and commercial evidence in AGENTS.md). Inspected
`internal/models/sessions.go` blob `73211613e5be4436fa4ab8b2fb690f19021f8f60`
for absolute and idle checks, `internal/tokens/service.go` blob
`6cf445cf119011a036cf8e3166329918aa91cceb` for refresh rejection, and
`internal/api/token_test.go` blob `aac47fdbfed7b50cfe27ede45226aa015c8fa5fb`
for unit coverage. No upstream or runtime implementation was copied.

Use the pinned [local stack](email-change-qualification.md) and run the
two provider policies in separate disposable processes:

```sh
bash scripts/qualify-email-change-loopback.sh --qualify-session-timebox
bash scripts/qualify-email-change-loopback.sh --qualify-session-idle
```

The ten-second absolute limit denies an older session even when it was
refreshed before its deadline. Under the ten-second idle limit instead,
the inactive session cannot refresh while a session maintained by an
in-window refresh still succeeds. The local provider returns
`session_expired` and no replacement session for both expired cases.

These intentionally short local settings are not production defaults.
This evidence is for the actual provider refresh boundary; it does not
measure the already-issued access-token window in a product, establish
hosted project policy, or stand in for signed-device acceptance.
