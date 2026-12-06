# Identity account deletion and hold conditions (100, 122)

Baseline `1a6d0f79bab83e28efe33908ee1cb980e5c7a717`. Inspected
pinned Supabase Auth MIT `de07a71a7245e11076c5cc385afd6cd55b71ef76`:
`internal/api/admin.go` hard deletion and session handling (blob
`b141ebee71ac438c46e4f8847f311701e497a13f`) and
`internal/models/user.go` (blob `661c206670d4d62f3092c513282b695faa7a1926`).
Commercial and license references are in AGENTS.md. No provider or
application runtime code was copied or changed.

Build the backend using the [pinned disposable setup](api-session-inventory-qualification.md)
and run `bash scripts/qualify-email-change-loopback.sh --include-api-deletion`.
The real Identity API rejects deletion without configured lifecycle hooks
and rejects incorrect reauthentication. A customer who is the last active
organisation owner receives an ownership hold. A distinct account with
an unresolved product erasure dependency receives a cleanup hold. Neither
blocked path invokes billing or application cleanup, and their provider
sessions remain active.

A separate eligible synthetic account has no dependencies or billing and
uses only explicit in-memory lifecycle fixture hooks. Through the real
provider its password stops working after hard deletion. Only that account
reaches the fixture hooks and only the completed deletion produces an
anonymous audit event. This is not evidence that a real product cleans
up data or entitlements, nor that real subscriptions or customer accounts
were touched. Hosted and authoritative product acceptance remain open.

## Required audit before irreversible operations

After verified reauthentication, ownership and product checks, and any
required store acknowledgement, the API must record an anonymized deletion
intent before cancelling billing or deleting. The intent is not a
completion receipt. The existing anonymous completion event is still
written only after provider deletion is confirmed. This does not make the
billing vendor, provider deletion, and Identity audit log a single remote
transaction, and does not resolve retention or real product cleanup.

The disposable HTTP fixture interrupts audit writes for an otherwise
eligible account with a synthetic active subscription. It verifies no
cancellation or cleanup attempt occurs and its ordinary session remains
active. With audit available, the fixture separately verifies actual
deletion of the eligible synthetic account and one anonymous intent and
one anonymous completion event. No real accounts or paid services are
accessed.

The erasure hold can be inspected by the application service, but the
database no longer allows that service or Auth runtime roles to release
it. The operator CLI verifies the approved product signature and local
artifact digest before recording the evidence through verified TLS in
an independently controlled operator environment. Disposable SQL
checked the role boundary, and a signed synthetic receipt plus matching
artifact passed through the complete operator command on loopback TLS.
No real product artifact or operational authorization has been assumed.

Signed product account mapping uses the same independent operator
connection. Application credentials cannot write the dependency table
directly or submit an unverified mapping batch. The signed mapping
fixture records a dependency for only the exact synthetic account over
verified loopback TLS. The real disposable account-deletion fixture then
checks the revised schema: an operator-registered dependency still
prevents deletion, and a separately eligible account still follows the
audited deletion path. The provider, TestLab and other product repositories
are unchanged. This does not establish the completeness of any live
product's mapping export.

Offline HTTP tests also verify that provider outage during password proof,
or a temporary-session logout that lacks the provider's 204 confirmation,
stops before the erasure check and any subscription or deletion action.

Once the anonymized deletion intent is committed, Identity requires the
provider to confirm sign-out of other sessions before billing cancellation,
product cleanup or identity deletion. The current session stays available.
The disposable route test injects an ambiguous provider response at that
step and verifies that the eligible account remains active and neither
cancellation nor cleanup starts. A later normal request still deletes only
that eligible synthetic account.
