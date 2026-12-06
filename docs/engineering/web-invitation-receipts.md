# Browser team invitation receipts (ID 113)

A transport success does not by itself confirm that an invitation was
issued or accepted. The web reference now checks the existing issuance
receipt (invitation ID, 43-character code and canonical expiry) before
displaying any code. Acceptance must name a valid organisation ID.
The existing bodyless revocation result remains supported. No action
automatically retries, and the server remains the authority for membership,
tenant access and code expiry.

The reference form binds requests and private output to the captured
session. Account/session changes clear the form and suppress an old
response. A malformed receipt never yields a success notice or discloses
an incomplete code.

Reference-first: Appwrite, BSD-3-Clause, owner source reference tree
`9aa1f4aef4ad25b0f9d49fd9b309f037bfcab22d`,
`src/Appwrite/Platform/Modules/Teams/Http/Memberships/Create.php` blob
`01a261a20fa36d880ea7d359dd09d90b666a1daf` scopes the invitation secret
and resulting membership to one transaction and avoids voiding a newer
secret. Identity preserves its own equivalent provider-independent contract;
no upstream code was copied.

On the pinned Node toolchain, typecheck, all 129 web tests and the offline
build passed. The mounted `web/scripts/qualify-invitation-receipts.mjs`
test used synthetic requests through the web API client. It denied missing
creation and acceptance receipts, retained 204 revocation, and suppressed
a late code after a session change. No real invites were issued, revoked
or redeemed. Hosted product acceptance remains separate.
