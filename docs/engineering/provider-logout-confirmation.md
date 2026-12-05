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
