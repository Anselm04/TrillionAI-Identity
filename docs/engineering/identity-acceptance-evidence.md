# Identity acceptance evidence update

Original evidence baseline `e1c793835432135ded002baa559f60b03807b0da`. The closeout checkpoint below reviews changes through `6793eb6aa11b964f07504d0254c4e5f1538d2acc`. The 135 original requirement IDs remain in the [historical ledger](requirements-135-evidence-ledger.csv). This update records the specific acceptance criteria exercised by current tests. Rows can be partially qualified where the requirement includes several flows. Supabase and configured products own the corresponding live evidence.

| Requirement IDs | Executable evidence | Verified boundary and remaining acceptance |
| --- | --- | --- |
| 1, 12, 16, 17, 25, 51, 58 | `web/test/identity-auth-client.test.mjs`, `web/test/validation.test.mjs`, `flutter/test/identity_auth_test.dart` | Input validation and SDK request routing. Real email delivery, signup confirmation and returned credentials need live acceptance. |
| 5, 6, 26 | `backend/test/passwordless.test.mjs` | The email initiation contract uses an existing account and safe callback. The provider's code delivery and redemption and the other login methods in 26 need separate evidence. |
| 29, 32, 83, 127 | `sdk/test/oauth.test.mts`, `web/test/oauth-consent.test.mjs`, `backend/src/managed-oauth-provider.test.ts`, `web/test/safe-next-path.test.mjs` | PKCE, trusted callbacks, replay, consent and the Supabase registration request contract. SAML, live provider redirects and native delivery remain open. |
| 34–37, 44–46 | `backend/test/session-id.test.mjs`, `backend/src/refresh-session-guard.test.ts`, `scripts/test-session-inventory.sql`, `scripts/test-session-atomic-audit.sql` | Session inventory, active-session and refresh binding checks, revocation scope, and audit rollback. Real provider and cross-device session behavior remain open. |
| 53, 54 | `flutter/test/password_field_test.dart` and the React and Flutter password fields | Flutter masks and reveals without altering the value, and supplies the new-password autofill hint. React uses native autocomplete hints. Browser and operating-system password-manager behavior remain unverified. |
| 65, 69, 71, 72 | `backend/src/mfa.test.ts`, `backend/src/authz.test.ts`, `web/test/mfa-factor-selection.test.mjs`, `flutter/test/mfa_factor_selection_test.dart` | TOTP factor selection and fresh MFA authorization. Live enrollment, removal and provider challenges remain open. |
| 70, 101 | `backend/src/mfa-recovery-assessment.test.ts`, `backend/src/mfa-recovery-rejection.test.ts`, `scripts/test-recovery-versioned.sql` | Independent review accounting, dispute denial and version isolation. See the approval and confirmed reset evidence below. Owner recovery remains open. |
| 73–76 | `backend/test/shared-rate.test.mjs`, `backend/test/shared-rate-http.test.mjs`, `scripts/qualify-rate-rolling-concurrency.sh` | Shared API quotas and source and target separation. The API tests do not qualify every direct provider sign-in route, account lockout policy or production throughput. |
| 87 | `backend/src/required-audit.test.ts`, `scripts/test-invitation-atomic-audit.sql`, `scripts/test-product-erasure-barrier.sql` | Fail-closed completion and transactional audit for the exercised operations. A full audit inventory and independent tamper-evidence verification remain open. |
| 100, 122, 123 | `scripts/test-product-erasure-barrier.sql`, `backend/src/deletion.test.ts` | Registered dependencies block hard deletion. An authorised receipt releases one dependency and supports exact retries. Real product linkage, scoped retention decisions and complete erasure remain open. |
| 112, 113, 116, 133 | `backend/src/organisation.test.ts`, `backend/src/authz.test.ts`, `backend/test/invitations.test.mjs`, `scripts/test-invitation-atomic-audit.sql` | Tenant permissions, invitations, audit transactions and cross-tenant denial in tested flows. Production tenancy still needs provider acceptance. |
| 121 | `backend/test/pagination.test.mjs` | Pagination and propagation of failed reads. Product data export completeness remains open. |
| 127, 130 | `flutter/test/auth_callbacks_test.dart`, `scripts/test-native-auth-associations.py` | Exact HTTPS configuration and generated association-file boundaries. Signed Android and iOS device callbacks still need hosted test associations. |
| 131 | `backend/test/readiness.test.mjs` | Readiness failure and timeout handling. Provider monitoring and alert-delivery configuration remain open. |
| 134, 135 | `backend/test/service-credentials.test.mjs`, `backend/test/shared-rate-http.test.mjs`, `backend/test/stripe-billing.test.mjs`, `backend/test/stripe-webhook.test.mjs` | Scoped credential checks, cross-instance quotas and billing contract checks. Live billing entitlement acceptance remains open. |

Requirements absent from this table retain their historical evidence and unresolved classification. Passing the original inventory validator proves list integrity. It does not establish a feature's acceptance.

## Independent recovery approval

Requirements 70 and 101 now have a disposable PostgreSQL test in
`scripts/test-mfa-recovery-approval.sql` for case-bound approval. The test demonstrates
denial without two independent reviews, wrong-role and wrong-session denial,
single active approval, time-bounded decision storage, and audit insertion.
The web and Flutter clients can submit an approval. The API response expressly
records zero factor or access changes. The subsequent confirmed reset is covered
below. Owner self-recovery governance remains open.

## Product-owned account mapping evidence

Requirements 100, 122, and 123 now include
`backend/src/product-lifecycle-evidence.test.ts` and `scripts/test-product-account-mapping.sql`.
The tests exercise Ed25519 evidence integrity and product/issuer matching, expiry,
unknown-account rejection, atomic import, stable retries and conflict denial.
A replay of a completed import does not recreate a product link already released
by an erasure receipt. Verification of real product exports, completeness of
coverage, and retention decisions remain environment and product responsibilities.

## Provider signup domain policy

Requirements 20 and 24 are partially covered by `scripts/test-signup-domain-policy.sql`.
The disposable Auth hook test demonstrates the empty configuration, deny-only
behavior, exact case-insensitive allow entries, fail-closed allowlist behavior,
and execution privilege boundaries. It covers the provider's pre-creation hook
contract. It does not qualify applying the hook in a live project, an automatic
list of disposable domains, or restrictions on email changes for existing users.

## User-visible password denial

Requirement 27 is covered for the included web password sign-in presentation
and Flutter client by `web/test/identity-auth-client.test.mjs` and
`flutter/test/identity_auth_test.dart`. Provider messages for wrong credentials,
unknown accounts and unverified email are not shown. Rate limiting or temporary
provider unavailability can still be explained without displaying provider
error details. These tests do not qualify other provider routes or timing behavior.
Reference: the owner Appwrite email session action (BSD-3-Clause, blob
`a866597e2a489c74892411006bdadda2dbd2f041`) uses the same invalid-credentials
failure for missing profiles and incorrect passwords.

## Web authenticator removal

Requirement 69 also has a provider delegation test in
`web/test/identity-auth-client.test.mjs`. It verifies that the client sends the
selected factor ID to Supabase unenrollment and preserves the provider's success
and error results. The React screen offers this action to verified customers.
The test does not exercise the browser screen, live provider removal, or
privileged factor reset after loss of all authenticators.

## Approved recovery factor inventory

Requirements 70 and 101 now include additional disposable PostgreSQL assertions
in `scripts/test-mfa-recovery-approval.sql`. They exercise claimant resolution
for the approved pending case and denial for absent approval, the wrong role
or session, an unknown case, and a closed case. The backend unit test
`backend/src/mfa-recovery-reset-preview.test.ts` checks count-only results and
rejects malformed or duplicate factor records. The preview leaves the
approval, factors and access unchanged. The subsequent reset has disposable
PostgreSQL coverage below. Browser, device and hosted-provider behavior still
require separate evidence.

## Approved TOTP reset and session revocation

For requirements 70 and 101, `scripts/test-mfa-recovery-reset.sql` exercises
approval, role and session binding, denial for mixed factor types, claimant-only
TOTP and session removal, challenge and refresh-token cascade, case closure,
audit rollback and same-session retry in disposable PostgreSQL. The web and
Flutter panels submit a separate confirmed reset request. Hosted Supabase
migration permissions, real device re-enrollment, and owner recovery require
separate acceptance.

## Erasure receipt artifact check

For requirements 100 and 122, `backend/src/product-lifecycle-evidence.test.ts`
exercises verifying the exact retained artifact bytes against the SHA-256 digest
in a signed cleanup receipt. Missing or altered artifacts fail verification.
This demonstrates evidence integrity. Actual product cleanup and retention
remain to be verified against product-owned records.

## Account HTTP contracts

Requirements 30, 60, 81, and 91 have executable coverage in
`backend/test/account-http.test.mjs`. The real Identity server rejects absent
and revoked sessions before profile reads, scopes profile writes to the verified
account, and exposes the tested security headers. Password updates require
current-password proof and cleanup of the temporary authentication session.
The test checks successful update and sign-out, plus the distinct response
when password update succeeds and session revocation is unconfirmed. It uses
a local Supabase fixture and does not exercise browser rendering or live
provider behavior.

Requirement 106 has partial coverage through
`scripts/test-mfa-recovery-reset.sql`. The owner can force removal of TOTP
factors and revoke existing sessions for a claimant with an eligible approved
case. General administrator password resets and independent force logout
remain open.

Requirements 40 and 128 have partial coverage in
`backend/test/config-boundaries.test.mjs`. It exercises rejection of insecure
production URLs and reusing the public key as the privileged key. It also checks
that local HTTP remains available for development. TLS termination and separate
deployed environments remain open. For requirement 129, the account HTTP
contract test exercises error status responses, and
`web/test/account-lifecycle-concurrency.test.mjs` and
`flutter/test/account_operation_generation_test.dart` exercise stale-result and
overlapping-operation guards. This covers the listed flows and guards.

## Product mapping inventory verification

For requirements 100 and 122, `backend/src/product-mapping-inventory.test.ts`
exercises verification of a signed inventory's exact batch set and distinct
account total. Missing or substituted batches, repeated batch IDs, duplicate
accounts across batches and wrong totals fail locally. A signed empty
inventory can be verified. Real exports and registry import remain separate.

## Signed-in phone verification

Requirement 93 has scoped coverage in `web/test/identity-auth-client.test.mjs`
and `flutter/test/identity_auth_test.dart`. The SDK tests exercise the provider
phone-change request, the SMS code confirmation contract, and rejection after
a session change. Real configured SMS delivery and phone-only signup or
sign-in remain open.

## Phone-only account contracts

Requirements 3 and 19 have scoped coverage in
`web/test/identity-auth-client.test.mjs` and `flutter/test/identity_auth_test.dart`.
The tests verify password signup and sign-in request routing, SMS OTP purpose
and code forwarding, and the existing-account-only flag for SMS sign-in.
`backend/src/verified-contact.test.ts` and `backend/test/account-http.test.mjs`
exercise explicit API opt-in, rejection before provider confirmation,
customer password reauthentication, and the email requirement for elevated
roles and email-addressed invitations. SMS delivery and live provider account
creation and session issuance remain open.

## Gate 6 closeout checkpoint

Reviewed `main` at `6793eb6aa11b964f07504d0254c4e5f1538d2acc`. The
tracked tree contains 253 paths. This checkpoint reconciles the evidence
listed here. The remaining IDs in the historical ledger still need
current source and test traceability before Gate 6 can close.

| Requirement IDs | Current evidence | Remaining acceptance |
| --- | --- | --- |
| 3, 19, 26, 93 | [#70](https://github.com/Anselm04/TrillionAI-Identity/pull/70) and [#71](https://github.com/Anselm04/TrillionAI-Identity/pull/71) cover phone signup, password and SMS sign-in, and signed-in phone verification in the reusable clients. | Configured SMS and live account creation, verification and sign-in. The other login modes in 26 require individual evidence. |
| 32, 127 | [#54](https://github.com/Anselm04/TrillionAI-Identity/pull/54) and [#55](https://github.com/Anselm04/TrillionAI-Identity/pull/55) provide hosted consent, managed public OAuth provisioning, configuration and revocation. The public-client SDK documents PKCE and trusted callbacks. | SAML, product-side ID-token verification where required, and configured provider callbacks. Draft #53 predates the managed implementation and its adapter is absent from the reviewed main tree. |
| 70, 101, 106 | [#66](https://github.com/Anselm04/TrillionAI-Identity/pull/66) covers an eligible approved non-owner TOTP reset with session revocation and an atomic audit record. | Owner recovery governance, general admin password reset and independent force logout, and hosted-provider acceptance. |
| 100, 121–123 | [#67](https://github.com/Anselm04/TrillionAI-Identity/pull/67) and [#69](https://github.com/Anselm04/TrillionAI-Identity/pull/69) verify signed cleanup evidence and complete mapping inventories offline. | Authoritative product exports, approved registry backfill, and product-owned export, retention, cleanup and billing evidence. |
| 127, 130 | [#57](https://github.com/Anselm04/TrillionAI-Identity/pull/57) adds offline checks for generated Android and iOS association files. The [#71 offline CI run](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/46400514585) passed backend, web, Flutter, OAuth SDK and disposable PostgreSQL on the PR revision. | Qualify the reviewed release revision, complete per-requirement regression coverage, and verify signed device builds and hosted associations in each participating product. |

### Social sign-in initiation

Requirements 4 and 26 have scoped social initiation coverage in
`web/test/identity-auth-client.test.mjs` and `flutter/test/identity_auth_test.dart`.
The shared clients restrict the available connections to host-enabled
Google, Apple, and Facebook and bind the exact HTTPS callback.
Configured signup, provider consent, account linking and callback
redemption still need live acceptance.

### Enterprise SAML initiation

Requirement 32 has scoped coverage in `web/test/identity-auth-client.test.mjs`
and `flutter/test/identity_auth_test.dart` for initiating SAML with the pinned
Supabase SDKs. The fixtures check that the product's provider UUID and exact
HTTPS callback are sent to Supabase, invalid settings fail before a request,
and the provider result reaches the caller. Configured federation, tenancy,
and native callback delivery require separate acceptance.

### Owner-triggered customer logout

Requirement 106 includes `DELETE /owner/customers/:id/sessions`. A current
owner session with fresh TOTP can revoke a customer account's existing
sessions. The SQL function rechecks the initiating session and both roles,
records the actor and subject in the audit log, and rolls back on audit
failure. `scripts/test-owner-customer-session-revocation.sql` exercises
these boundaries in disposable PostgreSQL. General administrator password
reset and hosted Supabase acceptance remain open.

### Owner-assisted password recovery

Requirement 106 has source and fixture coverage for owner-assisted password
recovery through verified customer email. The database denies ineligible
accounts and audit failure. The account HTTP fixture checks that a caller
cannot override the recipient and a provider failure is surfaced. The web
callback is restricted to the assisted recovery route and uses Supabase's
recovery token verification after user confirmation. Hosted delivery, email
template configuration, and callback redemption require live acceptance.

### Password strength feedback

Requirement 52 has client-side strength feedback on web and Flutter signup,
recovery, and authenticated password change. The estimate is advisory and
independent of the existing submission policy. The web estimator is
lazy-loaded. `web/test/password-strength.test.mjs` and
`flutter/test/password_field_test.dart` cover predictable passwords and
passphrases. The Flutter widget test also exercises its accessibility label
and removal of the meter when the password is cleared.

### Independent audit checkpoint verification (requirement 87)

Identity can verify a bounded, independently signed audit export offline. A
trusted witness must retain the previous checkpoint digest and last event ID
separately from the export bundle and supply both in the trust file. Use an
explicit null anchor only when independently establishing a new genesis.

The checkpoint is a compact UTF-8 JSON array in this exact order: protocol
`trillionai.identity.audit-checkpoint.v1`, exact HTTPS Auth issuer, previous
checkpoint digest (null at genesis), previous last event ID (string `"0"` at
genesis), current last event ID (decimal string), count, and SHA-256 of the
exact export bytes. Its detached raw Ed25519 signature is 64 bytes. The export
is a JSON array of events containing decimal string `id` and string `action`
fields. Event IDs strictly increase but can have legitimate sequence gaps.
The offline verifier takes at most 10,000 events or 4 MiB per checkpoint.

From `backend`, using the checked-in dependency lock:

```sh
node --import tsx scripts/verify-audit-checkpoint.ts trusted.json checkpoint.json signature.bin events.json
```

The trust JSON supplies `issuer`, `publicKeyPem`, and `anchor` with
`checkpointSha256` and `lastEventId` (or an explicitly approved null genesis).
Source files and trust anchors are not secrets, but actual audit exports can
contain private data and must stay in the authorized evidence store.
The command prints only the new digest, boundary and count.

Tests exercise changed bytes, wrong keys or issuer, broken predecessor,
reorder and replay, count/end mismatches, and the offline command without
provider credentials. This detects changes after independent sealing. It
does not prove the collector captured every event, that every required
action is audited, or that an independently operated witness exists.
Do not advance an export watermark past transactions that have not committed.

### Audit collection boundary and coverage (requirement 87)

The database operator can collect one page with
`public.identity_capture_audit_page(previous_verified_id, page_size)`, at most
1,000 rows, in a standalone autocommit statement at READ COMMITTED. Use a short
statement timeout. The returned IDs are decimal strings; preserve numeric order
and the exact serialized bytes used for independent signing. Actor and subject
IDs are private evidence, not public output. An empty page leaves the anchor
unchanged. On SQLSTATE `55P03`, no page was collected; retry the same boundary
with backoff. Never skip ahead to the sequence value or a standalone MAX query.
Advance only after the successfully verified checkpoint and export are retained.

A bounded read briefly excludes table writers; it does not queue behind them.
It refuses a stale isolation level, capture in a transaction holding an audit
write lock, and unsafe sequence settings. This relies on trusted operators
preserving the increasing identity sequence and using normal generated IDs:
do not reset it, change its cache, or override IDs. It cannot recover rows that
were never written or were changed by a trusted operator before collection.
The callable function grants no privileges to application roles.

| Existing audit source | Boundary |
| --- | --- |
| Organisation creation; membership update/removal; invitation issue/accept/revoke; client and service credential registration/revocation | SQL transaction with the Identity state change. |
| Session revocation; MFA recovery request/review/reject/approve/reset; owner-authorized customer session revocation and recovery; owner recovery proof | SQL transaction with the Identity state change. A password-recovery authorization is not delivery; a proof record is not a reset. |
| Managed OAuth transitions; product erasure receipts and account mapping imports | SQL transaction with the local transition/receipt only. Remote provider actions and product erasure are not part of that transaction. |
| Backend login, logout, password change, subscription cancellation, personal export, account deletion | Required audit write before success is returned. Only backend-observed events; an external action can succeed before audit storage fails. Do not interpret a 503 or missing audit row as proof the external action did not happen. |
| Direct SDK/provider registration, verification, MFA/passkeys, refresh, recovery completion; provider and product failures | Not proven by the Identity ledger. Reconcile the accepted event policy to provider evidence and test failure paths separately. |
| Profile, billing/checkout/webhook, bootstrap and privileged changes outside the listed write paths | Source review does not classify all of these as required audit events or prove full capture. The approved outcome, retention, and privacy controls still need evidence. |

The concurrent disposable regression demonstrates the actual out-of-order
commit case without touching a Supabase project, then checks ordered pagination,
legitimate rollback gaps, unsafe settings, stale snapshots and role denial.
Independent witness operation, retention and coverage of all required events
remain separate acceptance work.
