# Authenticator loss and recovery (Identity)

Identity uses Supabase Auth as the **only** authority for TOTP factors. Identity supports multiple enrolled TOTP factors and does not offer recovery codes. Some provider versions have an opt-in recovery-code feature that is separate from this policy. Identity deliberately does not invent recovery codes, downgrade a privileged session to AAL1, accept a password-reset link as MFA proof, or permit a privileged MFA bypass.

## Prevent lockout

1. Sign in and complete MFA with the current verified authenticator.
2. On the account security screen, choose **Enroll backup authenticator**.
3. Configure the new factor on a **separate, secured device** and verify it with the provider. Its secret and QR code are shown only during enrollment; they are never saved by Identity.
4. At the next sign-in, select **Authenticator 1** or **Authenticator 2** and complete the provider-issued challenge. Provider verification is necessary to upgrade the bearer token to AAL2.
5. Preserve the secondary device independently, and keep contact/recovery details up to date.

## Lost primary factor

- If another verified TOTP factor is available, choose it on the verification screen. Then use provider-authorized account management to review the remaining factors.
- If **every** enrolled factor is lost, email/password reset, magic links, and ordinary support access **cannot** grant AAL2. Identity does **not** offer an automatic reset or an emergency owner bypass.
- The **lost-factor intake** is implemented as a rate-limited `POST /account/mfa/recovery-request` from a still-authenticated, email-verified account with an active Supabase session and an existing verified TOTP factor. It accepts an empty JSON object, creates an idempotent pending case in `identity_mfa_recovery_requests`, and writes `mfa_recovery_requested` to the audit log. It does **not** remove or reset a factor or restore AAL2.
- If every factor is lost **and no authenticated session remains**, this endpoint is inaccessible. Do not present a password reset or login link as an equivalent of successful MFA.
- A future support-assisted lost-factor **resolution**, if authorized, must be separately designed with strong independent identity proof, independently approved recovery, provider-supported administrative MFA operations, auditing, abuse controls, and session revocation. It is **not currently implemented**. Never instruct users to share passwords or authenticator codes with support.

## Security boundaries

- Verified factor identifiers are **selection only**, never authorization. The Supabase challenge-and-verify endpoint and bearer AAL2 provide authentication.
- The web and Flutter clients refuse a second-factor setup at AAL1 when a factor already exists; Supabase Auth remains the authoritative enforcement point.
- Owner/admin MFA is required server-side. Client UX disables privileged factor removal, but a client restriction alone is not a system-wide policy on direct provider API usage; production policy requires a provider-side hook or equivalent authoritative control if privileged factor deletion must be forbidden universally.
- These tests are offline and do not certify a live provider migration or authenticator recovery procedure.

Reference bases: the repository's Supabase and Appwrite read-only reference libraries, Supabase Auth MFA enrollment/challenge API, and Identity's own role/assurance guards.

## Engineering / deployment qualification

- Migration `20261123000001_identity_mfa_recovery_intake.sql` is source only until applied to an Identity-owned database in a separately authorized deployment.
- The intake function is restricted to `service_role`; the browser/mobile SDKs never call the RPC directly and must not receive service credentials.
- The authenticated API never accepts a user ID, role, factor ID, approval decision, unlock token, or arbitrary recovery action in the request body.
- The primary key on `user_id` prevents repeat requests from generating new cases; the application limiter bounds repeated endpoint calls.
- Pending cases remain pending; there is intentionally **no** public review, approval, token generation, account reset, direct factor-management, or special owner bypass.
- Approval, if engineered separately, must implement explicit reviewer separation, tamper-resistant review evidence, fail-closed state transitions, and independently enforceable provider-side MFA changes. Offline CI does not certify production migration behavior.

## Owner-only review queue

The recovery intake can be inspected, **not approved**, using
`GET /owner/mfa-recovery/requests?limit=25&after=<user_uuid>`.
The endpoint requires Identity's existing `guard("owner")`, which verifies the
Supabase bearer, active non-revoked session, owner role, AAL2 and a fresh
timestamped TOTP authentication event. It never accepts an arbitrary role,
user ID, status filter or provider factor ID from the browser.

- Pending cases are paginated with a stable UUID cursor, at most 50 cases per
  request. The API exposes only the user ID, role recorded at intake and
  creation time.
- The `RecoveryReview` web component is visible only to the owner; server
  authorization remains mandatory for every request. No recovery secrets,
  email addresses, tokens or MFA factor identifiers are returned.
- This is read-only. There is deliberately no approve, dismiss, unlock,
  credential-reissue or provider MFA unenrollment operation.
- The migration that creates `identity_mfa_recovery_requests` must be deployed
  separately with owner authorization before this queue can operate. Offline
  unit tests cannot certify database RLS or provider integration.

## Independent review attestations (not recovery authorization)

A separate audit-only workflow records a reviewer’s declaration that independently
held evidence was examined. The endpoint
`POST /admin/mfa-recovery/requests/:caseUserId/reviews` requires `guard("admin")`
and a recent provider-verified AAL2 TOTP challenge. The owner or an admin can
review a case, but **never their own case**.

The request body is strictly limited to `outcome` (`identity_evidence_sighted`
or `insufficient_evidence`), `method` (`in_person`, `verified_callback`,
or `verified_external_record`) and `evidence_reference_sha256`, a lowercase
64-character SHA-256 fingerprint of an independent reference held outside
Identity. Do not submit an identity document, personal data, passwords, OTP
codes or a fingerprint of a low-entropy personal identifier.

The `identity_mfa_recovery_reviews` database migration provides:

- A composite primary key preventing a reviewer from attesting twice to one case.
- Database checks against reviewing your own case, invalid method or outcome,
  unexpected evidence formats, inactive reviewer sessions and non-privileged
  reviewers. The pending case row is locked during each insert.
- An append-only review record and a corresponding audit entry written in the
  same transaction, using an invoker-rights function available only to
  `service_role`.
- No self-service or reviewer action that changes MFA factors, roles, tokens,
  sessions, entitlements, or account status.

The web queue is available to both admin and owner roles; its server-side
`/admin/mfa-recovery/requests` endpoint requires fresh privileged MFA.
These attestations are **human declarations, not automated verification
proof**. The present engineering does not automatically resolve or authorize
account recovery, even if multiple attestations say evidence was sighted.

This migration depends on `20261123000001_identity_mfa_recovery_intake.sql`.
Both are unapplied until a separately authorized deployment. PostgreSQL
transactions and Supabase provider operations require their own integration
qualification: successful Node, web and Flutter CI is not proof of running
database state.

## Evidence assessment, never authorization

The owner/admin review interface offers a **read-only independent review status**
from `GET /admin/mfa-recovery/requests/:caseUserId/assessment`. The endpoint
uses the existing provider-backed `guard("admin")` and checks that the case is
pending. It fetches a bounded set of review attestations and resolves each
reviewer's **current** global role. Invalid or truncated data fails closed.

The evidence assessment applies these rules:

- At least **two different**, currently privileged reviewers must attest that
  independent evidence was sighted, and one must currently be the owner.
- A self-review is ineligible. A reviewer who lost admin/owner privileges no
  longer contributes to the assessment.
- Any current privileged review saying `insufficient_evidence` results in
  `evidence_disputed`, even if multiple other reviewers sighted evidence.
- **Owner recovery**, including cases where a claimant became owner after opening the case, always reports
  `owner_recovery_requires_external_governance`: with a single global owner,
  ordinary owner quorum cannot work without allowing self-review.
- Every response sets `unlockAuthorized:false` and
  `mfaResetAuthorized:false`, regardless of the recorded evidence.

The status `independent_review_recorded` indicates *only* that review
attestations meet an evidence-accounting threshold; it **never** means
identity verification is confirmed, recovery approved, or MFA reset authorized.
Source review attestations are human declarations and the database migrations
remain unapplied. A separate, externally verified provider recovery procedure
and database integration qualification are necessary before recovery execution
could be considered. This release deliberately contains **no** MFA reset
endpoint, factor removal, privileged override or access token issuance.

## Rejection-only resolution of disputed cases

The only automated case closure implemented here is **rejection**, never approval.
When a privileged reviewer has already attested `insufficient_evidence`, the
owner may reject and close that disputed case using
`POST /owner/mfa-recovery/requests/:caseUserId/reject` with the exact body
`{"confirm":"REJECT"}`. The existing owner guard requires a verified
Supabase session, owner role, AAL2 and recent TOTP. Rejection is unavailable
for the owner's own case, any case whose requester is currently the owner, or
any case that was recorded with the owner role. Owner recovery always requires
external governance.

The `20261123000003_identity_mfa_recovery_rejections.sql` migration verifies
inside PostgreSQL that the actor is still the owner with an active session,
that the case is currently pending, and that a **different current admin/owner**
reviewer recorded `insufficient_evidence`. It locks the case row, inserts a
unique rejection decision, closes the case, and writes the audit record in one
transaction. The rejection has no access to provider MFA-factor mutation,
account unlock, bearer issuance, session permissions or role assignments.

**Limitations:** The recovery request table currently allows only one
lifetime case per account, including closed cases. Re-filing after closure
requires a separate case-versioning migration; the application must not claim
this is already available. This change is source-only until migrations are
applied and database transaction/RLS behavior is independently verified.

## Versioned recovery cases and independent history

Migration `20261123000004_identity_mfa_recovery_case_versions.sql` creates a
new `identity_mfa_recovery_cases` table with a random `case_id` primary key,
a per-user increasing `case_version`, and a unique pending-case constraint.
It retains the original one-case-per-user tables as historical evidence and
backfills any existing requests, review attestations and rejections as version
1. New cases have independent review and rejection tables keyed by `case_id`.
The migration replaces the existing service-role RPCs so new intake uses
versioned cases, and the reviewer APIs explicitly use case IDs (never account
IDs). A pending retry is idempotent; an additional request following closure
creates the next version rather than overwriting evidence.

The owner/admin queue displays both account ID and case ID/version. All review,
assessment and rejection actions query the *requested case* and verify its
owner/claimant identity from server-side case state, not from the supplied
case ID. The owner cannot reject their own account's case, and reviews from a
closed older case cannot satisfy the new case's independent evidence threshold.
Versioned rejection does not affect credentials, sessions, assurance or MFA.
The original source migrations remain available as historical migration steps;
run the four recovery migrations in ascending order, without editing previously
applied files.

A disposable local PostgreSQL service job exercises the four migration files
with a minimal isolated Supabase-shaped schema: copies legacy cases and
attestations, rejects an old disputed case, opens new independent versions,
prevents reuse of old reviews/rejections, verifies denial of role-spoofed intake,
and preserves historical records. This is a real database transaction check,
but it is **not** a live Supabase integration or a production deployment.

No migrations were applied to production or any live provider environment.

The assessment uses current claimant and reviewer roles in addition to the case's recorded role. This follows the current-policy check in the owner Appwrite MFA challenge reference (BSD-3-Clause, `src/Appwrite/Platform/Modules/Account/Http/Account/MFA/Challenges/Update.php`, blob `1f6e8744717780b4fbacf3b3022798b08307f921`) while preserving Identity's versioned review model and rejection-only resolution.

## Separate approval decision

A fresh AAL2 owner can record an approval for a non-owner case using
`POST /owner/mfa-recovery/requests/:caseId/approve`. The current owner must have independently attested evidence within the last day, a different current privileged reviewer must have corroborated it within that window, and no reviewer may have recorded insufficient evidence. The database rechecks the claimant's role, active approving session and case state under the case lock. It records the approver, corroborator, expiry and audit event together. No second active decision is recorded. An approval expires after 30 minutes.

This decision does not alter factors or grant access. Owner claimants remain subject to external governance. The owner Appwrite MFA reference (blob `1f6e8744717780b4fbacf3b3022798b08307f921`, BSD-3-Clause) informed rechecking current policy and serializing the state change.

## Approved-case factor inventory

The web and Flutter owner views can preview factor counts for a pending case
with an active approval from the same owner session. The API rechecks the
approval and review policy, then reads Supabase's Admin MFA factor inventory.
It returns counts without factor IDs or secrets. The preview neither consumes
the approval nor authorizes execution.

Source: the Supabase reference's
`apps/docs/content/guides/auth/auth-mfa.mdx` (Apache-2.0,
blob `eafe8f996c7fede0574b56d07ace229741787486`) establishes the provider's
factor inventory. The pinned Supabase JavaScript SDK uses
`GoTrueAdminApi.ts` (MIT) for the server-side list operation, which calls
Supabase Auth's `internal/api/admin.go` (MIT, revision
`0725a1d90cd9fbbb2a26f3baf18afd400a436f66`). The database policy extends
Identity's existing approval checks and case-to-claimant binding.

## Execute an approved TOTP reset

In the web queue or Flutter recovery panel, select the case and choose
**Reset approved TOTP**. The action requires the approving owner's same active
session, a fresh TOTP challenge, current independent review eligibility, and
an unexpired approval. This path covers non-owner accounts with verified TOTP
and no other factor type. The connection performing the migration must have
the existing Identity session-revocation permissions and permission to delete
from Supabase Auth's MFA factor table.

The reset revokes the claimant's existing Auth sessions and removes their TOTP
factors. Case closure, the reset receipt and the audit record commit together.
If the response is lost, repeat the action from the approving session to
confirm the original reset without revoking sessions created afterward. The
claimant signs in normally and enrolls a new authenticator. Privileged
access still requires provider-verified MFA. Services that validate a JWT
without checking its session may still accept old tokens until expiry.

Sources: Supabase Auth MIT revision
`0725a1d90cd9fbbb2a26f3baf18afd400a436f66`,
`internal/api/admin.go` for scoped factor removal,
`internal/models/sessions.go` for `Logout`, and
`migrations/20221003041349_add_mfa_schema.up.sql` for challenge cleanup.
Identity combines these provider database operations with its existing approval
check in one transaction. The migration is prepared for a separate approved
rollout. Disposable SQL tests exercise a provider-shaped schema.

## Owner lockout: proof verification only

The ordinary lost-factor reset still rejects owner claimants; it has not been
relaxed. Requirements 70 and 101 now have an offline proof verifier for a
future separately governed owner recovery operation. It does not replace
Supabase Auth or add an endpoint, an operator reset, or an emergency bypass.

The verifier takes a trusted stored challenge and two pre-enrolled public
keys: one for the owner, and one held independently by the approver. Each
signs a purpose- and role-specific transcript binding the exact Auth issuer,
owner account, challenge ID, validity window, and accepted evidence digest.
A valid pair returns only a transcript digest. It does not enroll anyone,
record approval, change authenticators, issue a session, or prevent a second
call to the verifier with the same input.

Before any operational use, independently establish the authorized approver
and enrollment/change process. The executor must recheck both enrollments
and the current owner under lock, consume the challenge exactly once,
execute only the narrow provider-supported reset, and commit tamper-evident
audit evidence. Until that path is built and qualified, a successful
preflight must never be treated as permission to reset.

### Offline ceremony storage

The owner-recovery ceremony migration adds enrollment generations, bounded
challenges and audit-linked proof receipts. It grants no access to application
roles, including the service role, and does not modify any Auth table or
enable a reset. The proof recorder consumes a stored challenge once, checks
that its enrollment is still active and belongs to the current owner, and
rolls the receipt back if the audit write fails.

This database boundary assumes the proof was verified against the exact
stored challenge and unchanged enrollment by a trusted caller. An executor
must do that verification and consumption in one controlled transaction.
The receipt is evidence that a digest was recorded, not permission to reset.
Real enrollment, independent custody, operations for rotation and recovery,
provider execution and independently retained audit evidence are not
qualified by this migration.

The internal owner-recovery recorder verifies both signatures against the
locked challenge and current keys in the same PostgreSQL transaction that
records the receipt. It uses the database clock, refuses missing or revoked
enrollment and returns no receipt on replay. It accepts only an operator-side
database transaction adapter; no API, service-role grant, enrollment tool,
or Auth mutation is provided.
