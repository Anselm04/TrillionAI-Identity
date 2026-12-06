# Authenticated password change (requirement 60)

On 3 December 2026, tested the signed-in Identity API password change
against the pinned disposable Auth, PostgREST, and PostgreSQL stack from
Identity base `5d0d0f37ed70f2b60ca8fdf0a36b818a7fe807c7`. The baseline
returned `502 password_changed_session_revoke_unconfirmed` for a valid
change after the provider's admin update had already revoked its sessions.

Reviewed Supabase Auth MIT `de07a71a7245e11076c5cc385afd6cd55b71ef76`
(commercial reference in AGENTS.md): `internal/api/admin.go` blob
`b141ebee71ac438c46e4f8847f311701e497a13f`, `internal/models/user.go` blob
`661c206670d4d62f3092c513282b695faa7a1926`, and `internal/api/logout.go`
blob `310b7c0d60688fff3d62ca73b2c71b616c88b882`. At this revision
the admin password update terminates the account's existing sessions
in its database transaction. An additional logout can no longer be
authorized by the former bearer. No upstream implementation was copied.

The API still verifies the current password and principal, cleans up
the temporary reauthentication session before changing the password,
and requests global sign-out. If that logout is unconfirmed, a bounded,
service-role-only **read** confirms an existing authenticated account
has no remaining session rows in the authoritative Auth store.
An error, existing session or missing account never confirms sign-out;
the API still records the required audit and returns the unconfirmed
outcome. This read creates no sessions, grants no client role, and
does not alter recovery or MFA. Apply the migration before enabling
the fallback in an approved hosted rollout; no rollout was performed.

The real loopback replay denied an incorrect current password without
revoking a prior session, then accepted the authenticated password
change, rejected the old password and prior refresh, accepted the new
password for the same account, and recorded one audit event. HTTP
fixtures cover active sessions and a failed confirmation read; SQL
tests cover a missing/null account, positive no-sessions proof, and
restricted execute permission.

Replay from the [pinned setup](api-session-inventory-qualification.md)
with `bash scripts/qualify-email-change-loopback.sh --include-api-password-change`.
The shared signing setup is generated only in the disposable stack;
no live key, customer data, hosted configuration or signed device is
used. This does not promise the expiry of already-issued credentials
accepted outside Identity.

## Authenticated provider mutation and password-change notice

The prior admin-backed mutation did not trigger the provider's
password-change notice. Identity now uses the provider's authenticated
self-service update with the original guarded access token; the temporary
current-password proof session is closed before this update and is never
used as the mutation credential. The tested provider implementation validates
the original token's MFA/reauthentication policy, applies its password rules,
and emits a notice only when configured. Identity does not fall back to
administrative mutation if provider proof is required. It verifies the returned
account, confirms global sign-out, and requires audit as before.

See [the scoped security notification evidence](security-notifications.md).
Offline HTTP tests also distinguish provider reauthentication refusal and
an unconfirmed response from success. They do not send real mail or change
production provider settings.

Current-password proof uses the existing bounded provider transport without
following redirects or retrying. Provider unavailability is distinct from
incorrect credentials and stops the request before any password mutation or
success audit. Web and Flutter explain that the password was not changed.
The offline HTTP contract checks the route's deadline and no-mutation
behavior. The disposable provider regression separately verifies the
unchanged successful password update and prior-session revocation.

## Browser handling of partial completion

The reference browser now distinguishes three outcomes. An explicit
server response can confirm the password change while leaving prior-session
revocation unverified. A complete server receipt can still leave the
browser's own sign-out unverified. Full success requires both server proof
and a cleared browser session. These are described in text and with
explicit notice types, not inferred from words such as "confirmed".
No branch automatically resubmits the password. A later login invalidates
the earlier operation's notice, even if the cleanup returns afterward.

Reinspected installed Supabase Auth JavaScript 2.117.1 (MIT),
`src/GoTrueClient.ts` blob `84359112effefc8d1af99a8d8c237e385bb1588b`.
Its local sign-out can clear storage and still return a remote error,
so the browser checks the resulting local session rather than relying
solely on that result. Existing Identity API authority and Flutter are
unchanged. No provider code was copied.

Against baseline `4f0591097c3301bdc8b1991a5d5bcbe4e5ebb489`, the mounted
synthetic browser regression failed on the missing partial-outcome
guidance. After the change it verified remote partial outcome, local
cleanup failure, verified local success and suppression after replacement
sign-in, without actual accounts or credentials. Pinned Node typecheck,
131 web tests and the offline build also passed.
