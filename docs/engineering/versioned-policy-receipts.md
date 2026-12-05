# Versioned Identity policy receipts (13, 118, 119)

The optional storage layer is empty on installation. It neither publishes
a legal text nor changes signup, login, account access or existing consent.
Approved publication content, activation, presentation and signed-product
acceptance are separate. Terms acceptance and privacy notice acknowledgement
are different actions; neither is marketing consent or OAuth consent.
No legal claim is made.

Identity's server will provide the verified account and same active Supabase
session. The database accepts a receipt only for the exact current document
kind, opaque version label and SHA-256 digest. The protected tables do not
allow direct browser access or service-role writes. A repeat for the same
version returns its original timestamp and does not add an audit event; a
changed version does not inherit acceptance. Receipt and audit write
atomically. The receipt carries no document text, network address or bearer.
Account deletion removes its associated receipt rows; audit retention and
product export are separate concerns.

## Reference and verification

Inspected the owner's Keycloak reference at
`364447ebf982c2c7b95bae5ddaec167ab0fdbcf8`, exact
`services/src/main/java/org/keycloak/authentication/requiredactions/TermsAndConditions.java`
blob `5e147cb519868f70cce8e66e5127ca6811058aa9`, Apache-2.0 license
blob `d645695673349e3947e8e5ae42332d0ac3164cd7`.
[Red Hat's customer case](https://www.redhat.com/en/resources/apa-it-customer-case-study)
describes use of its commercial sister product; [subscription requirements](https://access.redhat.com/kb/7044244)
are documented separately. Reused the explicit user action and server
timestamp as design principles. The reference stores a timestamp attribute;
Identity additionally binds it to the exact document version and digest.
No provider or upstream code was copied.

The disposable PostgreSQL fixture verifies empty installation, role grants,
wrong subject or session, expiry/revocation, digest and action binding,
repeat behavior, audit refusal rollback, new-version separation, and account
deletion. The normal disposable PostgreSQL CI job runs the same SQL.
No hosted database was changed. Product presentation and caller-scoped export
still require qualification, along with legal text and approval to publish.


## Optional Identity API

`IDENTITY_POLICY_RECEIPTS` defaults to false (both routes absent).
When deliberately enabled against a qualified environment, the authenticated
`GET /account/policy-receipts` returns only current versions and the caller's
matching receipt timestamp, or an empty list when nothing is published.
`POST /account/policy-receipts` requires the exact kind, version, SHA-256
digest and explicit action. The server never accepts a caller-supplied
account or session field. The API does not send document text, infer that it
was shown, or enforce acceptance. The host must present approved, verified
document bytes to the user before offering the action. Stale state requires
a fresh read; persistence errors never return success. No live feature
activation, document publication, or product installation is implied.

Offline HTTP tests exercise strict request fields, the authenticated subject,
disabled and empty states, distinct actions, stale updates, private no-store
delivery and neutral errors. Disposable PostgreSQL separately checks that
the status function matches only the exact current version, never borrowing
an old receipt, and rejects inactive sessions and ordinary client execution.

## Disposable provider and API proof

```sh
bash scripts/qualify-email-change-loopback.sh --include-policy-receipts
```

This opt-in fixture publishes three fabricated digest records only inside
temporary loopback PostgreSQL. Two synthetic accounts confirm through real
disposable Supabase Auth with Mailpit. The actual Identity API and PostgREST
verified current-version status, stale version and digest rejection, distinct
terms and privacy actions, a stable repeat timestamp, and one attributed
audit for each action. The other confirmed account never saw a timestamp.
The signed-out caller could neither read nor write using its old session.
Both existing email-change orders also reran. This does not publish or prove
any hosted policy text, document display, signed client or configured route.
