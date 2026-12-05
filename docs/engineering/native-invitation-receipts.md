# Flutter team invitation receipts (ID 113)

The reference Flutter view does not infer creation or acceptance from a
successful response status. It uses the same existing server response
contracts as the [browser](web-invitation-receipts.md): a valid invitation
ID, code and expiry before showing a code, and a valid organisation ID
before confirming acceptance. Revocation still accepts the existing
bodyless response. The form is recreated on a new session, and requests,
result handling and clipboard handoff check the active captured session.
This is not a new invitation service or a change to tenant authorization.

Reference-first: Appwrite, BSD-3-Clause, owner source reference tree
`9aa1f4aef4ad25b0f9d49fd9b309f037bfcab22d`,
`src/Appwrite/Platform/Modules/Teams/Http/Memberships/Create.php` blob
`01a261a20fa36d880ea7d359dd09d90b666a1daf`. Its membership/secret
lifecycle is scoped to its own tenant and response. Identity preserves
its existing typed response and session ownership; no code was copied.

Standalone Dart 3.7.2 passed the pure receipt checks and parsed the
changed files. The pinned Flutter widget fixture checks malformed
responses and prevents old-session disclosure with synthetic inputs.
It requires GitHub qualification, not installed or hosted acceptance.
No real invitations or clipboard data were used.
