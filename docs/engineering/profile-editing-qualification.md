# Profile editing (requirement 91)

Baseline `cf48fcead93981ab3cda232e2f132327f6af17bb`. Compared the owner's
commercially evidenced Appwrite reference
`9aa1f4aef4ad25b0f9d49fd9b309f037bfcab22d` (BSD-3-Clause, license and paying
customer in AGENTS.md): `src/Appwrite/Platform/Modules/Account/Http/Account/Get.php`
blob `ebfce0fbf1fd8b7ad9ef5b57c573d88e14573707` and
`src/Appwrite/Platform/Modules/Account/Http/Account/Name/Update.php` blob
`f41665ddfb9c718cf18fa64383969de5e0c1a81c`. Both operate on the authenticated
user rather than a client-provided target. Identity's existing API already
does that; no upstream source was copied and the server auth model is unchanged.

The web and Flutter editors now load the saved display name before editing.
Failed/malformed reads cannot enable Save. A save uses the current provider
session and sends only the normalized display name. An intentional clear is
distinct from a failed read. Late results cannot replace a new session's
editor. Existing server tests verify caller-scoped GET/PATCH, including a
submitted unrelated user ID and revoked sessions.

Exact-head qualification uses the Identity validation workflow: web state
tests, build and typecheck, disposable backend account HTTP tests and Flutter
widget cases for load gating, intentional clear, retry, rejected writes and
late previous-session responses. The native widget fixture does not certify
a signed production build or deployed product. AppForge was not changed.

## Save confirmation

The profile API returns the display name only after the account-scoped
PostgREST write returns its exact selected value. A missing or different
value is an unconfirmed write, not proof the profile stayed unchanged.
Reference web and Flutter editors show saved only when a successful
response contains the requested name (including an intentional empty
name). An incorrect success response disables editing until the editor
reloads the account's authoritative value; this avoids treating a lost
or incompatible receipt as success. Both editors also reload after
network failure or a server error. The original success message remains
in the response for older clients.

## Bounded profile storage reads and writes (91, 121, 129)

Reinspected Appwrite's caller-scoped
[Account/Get.php](https://github.com/Anselm04/Appwrite-Source-Code-Reference/blob/9aa1f4aef4ad25b0f9d49fd9b309f037bfcab22d/src/Appwrite/Platform/Modules/Account/Http/Account/Get.php)
(blob `ebfce0fbf1fd8b7ad9ef5b57c573d88e14573707`, BSD-3-Clause;
commercial reference in AGENTS.md). It distinguishes an absent account
from a reported record. Identity does not import that account model.
Its existing owner-scoped profile remains in the same store, with the
transport deadline implemented with the pinned MIT PostgREST client
1.21.3 `src/PostgrestTransformBuilder.ts` (blob
`4619ed2ab2aa7325b641ad207cec63a02fd8c852`).

Profile storage requests have a four-second deadline. A successful
no-row result can show a blank profile; failed or malformed storage
cannot. Account export shares the validated read, refuses a partial
export after failure, and preserves an existing string even if an old
profile exceeds the current editor limit. A write without a matching
acknowledgment remains unconfirmed and is not retried automatically.
No provider policies or data-retention rules were changed.
