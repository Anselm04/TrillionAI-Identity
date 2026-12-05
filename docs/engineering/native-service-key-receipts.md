# Verify the one-time Flutter service key receipt

The Flutter reference now enforces the existing Identity issuance receipt,
including the expected key shape, scope and one-time display flag, before
displaying a key. Starting another issuance removes the previous display.
Late results are not displayed in a replacement account/session. A missing
or invalid receipt does not trigger a retry or mean nothing was created;
the operator can inspect the credential list. There is no server,
dependency, deployment or actual consumer change.

Reference-first: Supabase Auth MIT `de07a71a7245e11076c5cc385afd6cd55b71ef76`,
`internal/models/oauth_client.go` blob
`1e34c187959509fc33069f2ca247f64d9e7c300c` and existing Identity
`backend/src/service-credentials.ts` distinguish confidential access and
client-visible outputs. These are Identity service keys, not provider
OAuth keys. No upstream code was copied.

Standalone Dart 3.7.2 verified the receipt helper and parsed the touched
files. Pinned Flutter CI is required to run the authored synthetic widget
test of display, ambiguous replacement and stale response. No real secret,
account, host vault, or production consumer was used.
