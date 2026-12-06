# Flutter account mutation receipt and scope

Identity confirms a signed-in password change with both `updated: true`
and `signedOut: true`. The reference Flutter UI previously read the first
field only. It now requires both before clearing the local session or
displaying a successful password change. An explicit API error confirming
the password changed but prior session revocation was not proven is shown
separately; the new password is not automatically submitted again.

The lost-factor request already required `requested: true`. Its display
now also verifies that the captured provider session and account-operation
ticket are still active after the response. This does not authorize an MFA
reset or change backend behavior.

Supabase Auth MIT revision `de07a71a7245e11076c5cc385afd6cd55b71ef76`,
`internal/api/user.go` (blob `f96b174ef7fcc1df90660aed9eb7ada6858840f8`),
uses an authenticated user update and returns a user record, not an Identity
session-revocation receipt. The latter is defined by Identity's existing
`/auth/change-password` route and tested in `backend/test/account-http.test.mjs`.
No upstream code was copied. Standalone Dart 3.7.2 exercised the receipt
helper and parsed the touched sources; pinned Flutter CI is still needed.
