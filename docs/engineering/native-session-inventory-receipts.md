# Flutter session inventory and revocation receipts

The Flutter reference checks the existing private inventory projection,
including the matching unique current session, before rendering dates or
actions. A refresh clears any old display before considering a new
response. Revocation requires the actual scoped API's 204 response and
an unchanged caller session. Other or missing replies lead to a reload
notice, not an optimistic success or retry.

Reference-first: the MIT Supabase Auth revision
`de07a71a7245e11076c5cc385afd6cd55b71ef76` returns 204 from its exact
logout transaction in `internal/api/logout.go` (blob
`310b7c0d60688fff3d62ca73b2c71b616c88b882`). Identity's API keeps its
existing stronger account-owned session selection and audit checks. The
client does not authorize revocation; it verifies the expected receipt.
No provider code was copied.

Standalone Dart 3.7.2 verified the inventory and bodyless response
helpers and parsed the touched source. Pinned Flutter CI will run the
authored fixture. No hosted or signed-device acceptance was performed.

The native reader now also checks the final HTTP status before any rows
are accepted. An HTTP 200 with exactly the session-list envelope is
required; pending and partial replies cannot restore cleared rows or
allow revocation from an unconfirmed list. The captured login, existing
row validation, and no-retry behavior remain in effect.
