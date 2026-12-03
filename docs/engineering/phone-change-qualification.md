# Phone change qualification (requirement 93)

Identity baseline `5881ec8b6c3a3e34ea2e7c02a9c4b7b14a39c7e2`. Reviewed the
commercially evidenced Supabase Auth MIT revision
`de07a71a7245e11076c5cc385afd6cd55b71ef76` (see AGENTS.md). Exact reference:
`internal/api/verify.go` blob `90708b9efd374de55dca7c11c6e0727f8bd12afd`
routes phone-change verification, updates the provider identity, and issues
the provider session; `internal/models/user.go` blob
`661c206670d4d62f3092c513282b695faa7a1926` updates the phone, its confirmation
timestamp and clears prior tokens; `internal/api/phone.go` blob
`75659a3a808a146a4129addf975b5669e49a9801` normalizes a leading plus for storage.
No reference code copied. Supabase retains exclusive authority for OTP,
rate limits, expiry, redemption and session issuance.

Both SDKs bind the existing phone-change verification closure to the original
account and session. A valid request rechecks continuity before yielding a
closure. A confirmation with no returned session or user stays incomplete.
A reported success requires the provider response to identify the requested
account and number and carry a phone-confirmation timestamp; a newly issued
same-user session is accepted only if the SDK still holds that session. The
closure refuses concurrent attempts or reuse after a verified success. It
does not retry automatically or attempt a provider-side rollback.
These are checks around the provider SDK, not replacement auth controls.

Offline tests compare the request shape, partial response, stale session,
mismatched result and successful confirmation; the SDK fixtures do not send
any SMS. On-device and configured-provider acceptance remains open subject
to approved provider access. No provider settings, availability flags, paid
SMS, callbacks or deployments were introduced.
