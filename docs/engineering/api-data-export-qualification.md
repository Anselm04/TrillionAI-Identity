# Identity-owned data export (requirement 121)

On 3 December 2026, exercised the existing Identity API from
`f31046309d5df047667f09b1aa48798caaed2c39` using the
[pinned disposable Auth and PostgREST stack](api-session-inventory-qualification.md).
Inspected Supabase Auth MIT `de07a71a7245e11076c5cc385afd6cd55b71ef76`
(commercial reference in AGENTS.md), authenticated user endpoint
`internal/api/user.go` blob `f96b174ef7fcc1df90660aed9eb7ada6858840f8`
and provider identity model `internal/models/user.go` blob
`661c206670d4d62f3092c513282b695faa7a1926`. No upstream code was copied.
Used the existing organisations migration (blob
`59d76037fc6979706efdd9f3a14e3bab22b6169b`) and the existing keyset
pagination helper (blob `6c318e44e901688418da8232a50445b0e1600365`).

The authenticated `/account/export` responded as a no-store downloadable
JSON file. It contained the caller's account, profile and all 205 seeded
memberships across more than one page. The separate account's profile
and membership were not disclosed. An unauthenticated request received
no download. PostgreSQL recorded exactly one export event for the
authorized caller. Without a product hook, the export correctly
contained no product-owned data.

Replay with the session-inventory setup and
`bash scripts/qualify-email-change-loopback.sh --include-api-export`.
Only synthetic records and a disposable stack are used. This is evidence
for the Identity-owned part of the export, not product-specific exports,
production storage/retention guarantees or compliance certification.
No operating service, product or live migration was changed.

## Explicit export scope

The attachment preserves its existing account, profile, preferences,
policy receipts, memberships and `app` fields. It adds `export_scope`:
`account_records` is `identity`, `additional_records` distinguishes an
unconfigured adapter from records obtained through a configured adapter,
and `product_coverage` is `not_verified`. The built-in adapter can include
Identity-owned billing data; a configured adapter is not proof that
every host product supplied its records.

The web and Flutter reference screens describe the coverage before
exporting. The web download is scoped to the requesting session and
does not proceed after that screen's account operation becomes stale.
The Flutter entry retains the existing account-operation guard.
The disposable API fixture verifies both adapter states, the subject
boundary and required audit. No product data, hosted policy, or retention
certification is inferred from these results.

The mounted reference browser additionally delayed a synthetic export
response while the authenticated account signed out in another tab. The
stale response produced no download. A fresh sign-in of the same synthetic
account then received one download with the expected filename. This proves
the browser guard separately from the real backend adapter checks; it does
not add any product export claim or authorize an installed environment.

## Shared export paging budget

Reinspected the owner reference Appwrite team's `Memberships/XList.php`
(BSD-3-Clause, reference tree `9aa1f4aef4ad25b0f9d49fd9b309f037bfcab22d`,
blob `18b3698ebf7fbb67644ad42a1ba5b010362ec2b7`, commercial evidence
in AGENTS.md). Its internal tenant filter and strict cursor errors
support the same fail-closed principle; no PHP implementation was copied.
The pinned PostgREST client's abort signal was reused for transport.

Identity's existing caller scope and keyset pagination remain intact.
Membership and both consent receipt streams share one eight-second
paging budget. A malformed, incomplete, timed-out or non-advancing
page withholds the whole download and its success audit. The loopback
HTTP fixture checks one common signal across streams and refuses a
malformed later membership page. Disposable Auth/PostgREST/PostgreSQL
still exports all 205 caller memberships. The paging limit is not a
timeout for optional host adapters or evidence of a product-wide export.

## Optional adapter deadline and JSON boundary

The Identity API now bounds any configured additional export adapter to
four seconds and limits concurrent outstanding adapter calls. It passes an
abort signal; the built-in billing projection propagates it to the pinned
MIT PostgREST client. The server retains the slot until an adapter that
ignores abort actually settles, and discards its late result. This adapts
the existing Identity concurrency/deadline pattern in `shared-rate.ts`,
not the rate counter or any provider policy.

A configured adapter must produce a JSON record. If it throws, times out,
or cannot produce a record that can be serialized, the endpoint returns
unavailable before setting attachment headers or recording export success.
It neither returns a partial file nor retries for the customer. An
unconfigured adapter is still explicitly reported as unconfigured.
Unit tests exercise timeout, saturation, late completion and invalid
JSON. Loopback HTTP verifies failure withholds the attachment and audit;
the disposable provider fixture checks that legitimate adapter subsets
remain clearly labeled as incomplete product coverage.

## Explicit Flutter clipboard handoff

The Flutter reference button accurately labels its existing clipboard
destination. It requests a separate affirmative action before requesting
an export or writing to the system clipboard, and warns that other apps
may read or sync it. Cancelling or dismissing the prompt does nothing.
The session is checked after confirmation, after the API result, and
before reporting a completed copy. This does not change the server's
export contents or claim a native file-save flow.

The Flutter framework's `services/clipboard.dart` passes plain text to
the operating system (reviewed reference blob
`4483f64ef9309313310d371628317971c79fe230`); it does not give the app a
private clipboard. A widget regression exercises the prompt. Clipboard
behavior on installed signed devices remains unqualified.
