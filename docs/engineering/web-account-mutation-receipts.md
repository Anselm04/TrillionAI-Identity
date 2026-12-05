# Verify account operation receipts in the browser

Relevant requirements: ID-060, ID-070, ID-100, and ID-135. The reference
website previously treated any HTTP success as confirmation in four paths:
signed-in password change, lost-factor intake, permanent account deletion,
and direct subscription cancellation. The shared decoder intentionally permits
bodyless responses for other endpoints; even an invalid JSON body could
therefore reach one of these paths as an empty success.

The browser now requires the response fields the Identity API actually emits:
`updated` and `signedOut` for a password change, `requested` for lost-factor
intake, `deleted` for permanent deletion, and `cancelled` plus the expected
access date or explicit null for cancellation. Only boolean true counts.
The site does not automatically retry a mutation or clear the local session
on an ambiguous receipt. The existing operation generation and session
binding prevent an obsolete result from changing a replacement account.
This does not change any provider, billing or erasure operation.

Reference-first inspection: commercially operated Supabase Auth, MIT,
revision `de07a71a7245e11076c5cc385afd6cd55b71ef76`, implements distinct
response bodies in `internal/api/user.go` (blob
`f96b174ef7fcc1df90660aed9eb7ada6858840f8`) and
`internal/api/admin.go` (blob `b141ebee71ac438c46e4f8847f311701e497a13f`).
Supabase's direct admin-delete response is empty JSON; it is not a substitute
for the Identity server's explicit deletion receipt after its own checks.
The existing Flutter reference validates its own operation-specific booleans.
No provider code was copied.

Baseline `07940eada2800799028b32a28f1e53610643007b` reproduced an HTTP 200
with invalid JSON returning an empty body object to the caller. The transport
and contract regressions exercise this synthetic boundary, plus type checks
for the actual success fields. No live accounts, subscriptions, providers or
hosted services were used.

Pinned Node typecheck, 127 web tests, and the offline web build passed.
The mounted Chromium fixture, `web/scripts/qualify-account-mutation-receipts.mjs`,
uses the actual React application and web API decoder with a synthetic Auth
session and local responses. All four ambiguous successes stayed unconfirmed;
known positive deletion, cancellation, and lost-factor receipts were
accepted. No automatic repeat or sign-out occurred on ambiguous receipts.
