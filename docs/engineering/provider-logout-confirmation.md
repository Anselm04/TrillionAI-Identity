# Provider sign-out confirmation (IDs 46 and 60)

Identity's sign-out API and password-change cleanup require the pinned
Auth endpoint's direct 204 confirmation. They do not follow redirects
or retry an uncertain sign-out. A redirect, unexpected success-shaped
reply, timeout or transport failure is not success. If temporary
password-proof cleanup is unconfirmed, Identity does not proceed with
the password update. After a completed password change, the existing
independent session-inventory confirmation remains available when the
provider response is unconfirmed.

Pinned MIT Supabase Auth `de07a71a7245e11076c5cc385afd6cd55b71ef76`
owns each scope and transactional sign-out audit in
`internal/api/logout.go` (blob
`310b7c0d60688fff3d62ca73b2c71b616c88b882`), returning 204 only after
success. Identity changes its transport contract, not Auth session
semantics. No upstream code was copied.

The synthetic HTTP fixture checks explicit 204 acknowledgement,
refusal to follow redirects, unexpected 200 and transport failure,
audit only on confirmed sign-out, and existing password-change
cleanup and session-confirmation behavior. Hosted gateway acceptance
is separate.

## Actual Identity API scope qualification

`scripts/qualify-email-change-loopback.sh --qualify-api-logout-scopes`
exercises the compiled Identity API with disposable Auth, PostgreSQL,
PostgREST and two separately verified synthetic accounts. Local sign-out
ends only the caller session. Other-session sign-out ends the peer sessions
of that same account but preserves the caller. Global sign-out ends
all remaining sessions for that account. A different account stays usable
throughout. The tests check the provider's ability to refresh as well
as Identity's success response. The direct-provider scope fixture is
preserved separately. No hosted users or configuration are involved.

## Reference web scoped confirmation

The reference web app uses the audited API for other-device and
all-device sign-out and checks its exact scope receipt. Other-device
sign-out leaves the initiating session active. Global sign-out attempts
a local storage clear only for the same login, and a late response
cannot clear a replacement login. Existing direct local sign-out
remains available if the provider has already revoked the session.

The mounted disposable browser sends the other-device action to Identity
and verifies that the same tab stays signed in. A separate all-device
action checks the global receipt and returns its tab to the sign-in view.
Focused coordinator tests cover late responses, wrong scope, and local
storage failure. This is not hosted cross-device qualification.
