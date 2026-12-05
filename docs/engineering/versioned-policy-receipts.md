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
No hosted database was changed. API presentation and caller-scoped export
still require qualification, along with legal text and approval to publish.
