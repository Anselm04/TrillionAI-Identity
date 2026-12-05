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

## Expired access at the Identity API (36, 37, 38)

Baseline `665fc67e5fa47f6dd5ffc5c1e1fd9ddce7175bfa`.
The pinned Auth revision above was also checked for JWT parsing in
`internal/api/auth.go` blob `c9840bf9a30eb8215ea3fb48ffe74e60062f7612`
credential issuance and expiry in `internal/tokens/service.go`, and the
provider's compatibility input rule in `internal/api/token_refresh.go`
blob `3178b9ec9205f74df10cab4ad7de4cad04303eb6`.
Identity resolves each bearer with Auth and checks the bound active
session before returning protected data or refreshed credentials.

The real local provider issued a supported compact refresh credential.
Identity rejected it before asking the provider to refresh, due to an
Identity-only minimum length. The fix allows that exact supported shape
without changing the longer-token path, provider validation and rotation,
verified account checks, or active session validation.

With the pinned session-inventory setup, run separately:
```sh
bash scripts/qualify-email-change-loopback.sh --qualify-api-access-token
bash scripts/qualify-email-change-loopback.sh --qualify-api-access-token-modern
```
The fixtures set a twelve-second access token lifetime and request the
compact and modern provider formats respectively. The real Identity
API accepts the bearer before expiry, then denies it without returning
session data. The actual refresh endpoint returns new access for the same
verified principal and existing active session. The old access token
remains expired. No production token policy, hosted gateway, or signed
device behavior is established by this exercise.

## Concurrent-session policy (43, 48)

The Identity API and a disposable, real Supabase Auth, PostgREST and PostgreSQL
instance were exercised with the current default and with the provider's
single-session option enabled in the fixture only. The same verified account
logged in again and received a distinct session. In default mode, both
sessions could renew. With the optional policy enabled, renewal of the older
session returned a neutral 401 with no credentials; the later session and an
unrelated account still renewed, each under its original session ID.

An already-issued, unexpired access token for the older session remained
usable under its original identity. The setting is a **refresh-time policy**,
not immediate revocation or a cap on every already-issued access token. It
was not enabled outside the fixture. Neither hosted enforcement nor browser
and native session storage acceptance is established here.

Reference: Supabase Auth `de07a71a7245e11076c5cc385afd6cd55b71ef76` (MIT;
commercial reference in [AGENTS.md](../../AGENTS.md)).
`internal/tokens/service.go` (`6cf445cf119011a036cf8e3166329918aa91cceb`)
checks the second session's refresh ordering and tag; the no-tag regression in
`internal/api/token_test.go` (`aac47fdbfed7b50cfe27ede45226aa015c8fa5fb`)
specifies the older renewal denial. No upstream code was copied.

Build the backend and run the existing disposable loopback harness separately
with `--qualify-session-single` and `--qualify-session-multiple`. This replay
uses synthetic accounts only and does not print or transmit keys to external
systems.

## Optional Identity API access windows

When the default-off `IDENTITY_DATABASE_ACCESS_WINDOWS` option is enabled,
Identity's protected API and refresh response perform a second database
check using an independently configured operator policy. No policy row is
installed; if the feature is enabled without one, the API fails closed.
The runtime cannot edit that policy. A checked session can fail for
absolute age or elapsed time since the provider's recorded refresh
(using creation time if no refresh was recorded). Auth timestamps are
interpreted in UTC; the policy does not change those timestamps.

This is an additional Identity API boundary, not a Supabase setting.
Hosted operators must align it with provider policies, particularly for
idle renewal: the API verifies the result after the provider rotation,
and the provider must reject a refresh for a session it considers idle.
This change does not stop direct use of a bearer with another service
or prove hosted timing. Normal provider validation, MFA, roles and
revocation are preserved.

Run `bash scripts/qualify-email-change-loopback.sh --qualify-identity-access-windows`
against a disposable provider. The fixture confirms that an existing
unexpired bearer is denied by Identity after the optional absolute or
idle window, absolute age withholds renewed credentials, missing policy
fails closed, a current session still works and the runtime cannot
modify the policy.

## Optional Identity API session cap

An independently configured API access policy can also set a maximum from
1 to 50 eligible first-party sessions per account. The protected API
accepts the newest eligible sessions, ordered by provider creation time
with a stable ID tie-breaker. Sessions outside a configured absolute or
idle window are not counted. An older bearer or post-refresh credential
outside the cap is withheld as a session limit, not described as
provider revocation.

The same disposable API-window fixture verifies that an older, otherwise
valid bearer and its renewal are withheld while the newer same-account
session and an unrelated account remain usable. The old provider session
is not deleted. Other products and direct provider access remain outside
this optional policy until independently configured and verified.
