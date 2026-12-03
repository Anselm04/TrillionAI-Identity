# Identity audit checkpoint 01 — 25 November 2026

Baseline main commit: ca74a61593c412c17295dd02f9a751fa62f9d83a. Complete Git tree inventory: 153 tracked files, 38 test files/scripts. Inventory is not source qualification. This checkpoint is partial; no new test execution, deployment or runtime changes.

## Evidence-backed outstanding work
- Requirement 5/6 (passwordless): existing web and Flutter initiation/OTP functionality is present; PR #35 implements rate-limited backend initiation and client routing, remains draft with full offline qualification and reconciliation pending. Do not rebuild passwordless from scratch.
- Requirement 32 and developer integrations: sdk/typescript/oauth.ts and sdk/typescript/README.md establish an existing public-client PKCE SDK. The README explicitly says provider client provisioning is not implemented, registry metadata is separate, and SDK is not an ID-token verifier. flutter/lib/developer_applications.dart explicitly says registry does not provide OAuth sign-in. Finish provider-backed registration and verification as appropriate, preserving one provider; no second issuer. OAuth client_credentials is not implemented by opaque service keys (docs/SERVICE_CREDENTIALS.md); confirm provider-supported design before implementing.
- Requirements 70/101: backend/src/mfa-recovery-assessment.ts returns unlockAuthorized:false and mfaResetAuthorized:false for all assessments. server.ts provides intake, reviews, assessment, rejection only. Recovery completion/governance remains outstanding, not a reason to weaken existing MFA; owner recovery requires separate governance.
- Requirements 73–76: backend/src/server.ts uses express-rate-limit without distributed store; docs/SERVICE_CREDENTIALS.md explicitly requires distributed limiting before horizontal scale. Inspect provider-level controls and client-direct flows before determining full abuse-control scope.
- Requirements 121/122: backend/src/account-lifecycle.ts implements Identity-owned export and cleanup checks; explicitly states external products must register their own cleanup. docs/ARCHITECTURE-DECISION.md requires real product adapters and prohibits unapproved AppForge integration. Design/qualify adapter contract without connecting live products.
- Reproducibility/native packaging: complete tracked tree has no backend/web package-lock.json, Flutter pubspec.lock or native Android/iOS runner files. .github/workflows/identity-validation.yml installs dependencies and runs Flutter analysis/tests but no native builds. Decide package lock policy for Flutter, generate actual lockfiles in trusted environment, add native packaging/callback source and offline qualification as appropriate.
- Requirement 130: five-job workflow exists; no full audit suite was executed in this session. Do not claim it passed.

## Existing implementation to preserve pending independent qualification
backend/src/server.ts, guards.ts, authz.ts and config.ts show email/password registration/login/recovery, verified-email and role gates, recent privileged TOTP, active session checks, refresh binding, scoped logout, password change, profile, organisation membership/invitations, developer registry, service key introspection and Stripe webhook endpoints. Flutter main.dart shows email OTP, verified email changes, multiple TOTP functions, session management and account operations. React App.tsx shows TOTP, recovery, email change, account operations and passwordless component; BillingCheckout.tsx shows checkout and entitlements. Stripe bootstrap configures real provider adapter when configured. All 18 SQL files fetched and DDL indexed: core roles/profile/audit, organisation, membership, invitations, billing, developer clients, service keys, MFA recovery case versions, session expiry and atomic revocation audit. SQL semantics and tests not fully reviewed. Vendor code has not been audited.

## Next checkpoint
Complete content review of remaining files, including backend helpers/tests, React components/tests, Flutter tests, SDK tests, SQL bodies and vendored code. Record per-path/range coverage. Map all 135 requirements in docs/authentication-capability-register.md individually to source and tests; unknown remains uninspected. Run existing offline qualification only in an approved environment. No percentage of source completion claimed. No deployment, paid infrastructure or live validation. PR #37 remains the audit branch; do not merge without qualification.

## Concurrent audit capture

Reference-first baseline: Identity `e3d3ee3befd89c59ce730ddd918a6b6bd8d2d89e`.
Reviewed Appwrite `80dd3644f8d8d0870357272f08375b14c9304143`,
`app/controllers/api/databases.php`, blob
`8419d0d437709079463ea589a6af47467ba505df` (BSD-3-Clause; commercial
customer and exact license evidence in AGENTS.md). Appwrite reads bounded audit
records at a privileged resource boundary. Identity uses an operator-only SQL
boundary and must establish committed sequence order before advancing its
witness cursor, not the upstream application's listing offset. No upstream code
copied. PostgreSQL's [LOCK semantics](https://www.postgresql.org/docs/17/sql-lock.html)
and [sequence cache semantics](https://www.postgresql.org/docs/17/sql-createsequence.html)
inform the snapshot and allocation assumptions.

The new disposable PostgreSQL regression failed on the baseline (capture
function absent), then passed on PostgreSQL 17.12 after the migration: two
independent writer connections, capture refusal while the earlier write was
open, both rows recovered in order after commit, rollback gaps, page bounds,
unsafe sequence settings, stale/same-writer transactions and application role
denial. The existing repository CI also runs the regression on PostgreSQL 16.
No live migration or deployed collector was used.

## Disconnected witness and archive restore

Reference-first baseline: Identity
`bf56e1cfd5bcf48cdf2791c19046561c48d2c0f0`. Rechecked the bounded Appwrite audit
record reader `app/controllers/api/databases.php`, BSD-3-Clause reference above.
Rekor `14138ac688c766d278a24ab90af7600369a2696c`,
`pkg/util/checkpoint.go` blob `fe304f1e8e532585d6a5bfaec596f85fb7866c7e`
and Apache-2.0 LICENSE blob `d645695673349e3947e8e5ae42332d0ac3164cd7` separate
canonical checkpoint bytes from the signer. See the supported commercial
[Red Hat Trusted Artifact Signer](https://docs.redhat.com/en/documentation/red_hat_trusted_artifact_signer/1.5/secure-verifying_red_hat_signatures)
implementation for that pattern. Identity uses the established v1 compact
format and linked pages, not a Merkle tree or Sigstore service. No code was
copied and no package or external dependency was added.

1. Use the operator capture boundary documented under requirement 87. Keep the
   exact ordered JSON export in the approved private evidence store.
2. On the witness side, use the retained trust file (issuer, Ed25519 **public**
   key in SPKI PEM and preceding anchor). Approve an explicit null anchor only
   for a deliberate genesis. Review the provenance and capture boundary before
   preparing the manifest. From `backend`:

   ```sh
   node --import tsx scripts/prepare-audit-checkpoint.ts retained-start.json events.json > checkpoint.json
   ```

   Use a fresh output slot and require successful exit. Preparation writes
   canonical unsigned bytes without a trailing newline. Never pass a private
   key to any Identity command. The independent witness signs **those exact
   bytes** using its own approved Ed25519 tooling, producing a detached raw
   64-byte signature. Independently verify the bundle before advancing the
   cursor. Do not treat signing as evidence of capture completeness.
3. Retain the start trust file and terminal record outside the restored archive.
   The terminal record has `issuer`, `pageCount` (1 through 64), and
   `terminal` containing the previously verified `checkpointSha256` and
   `lastEventId` (decimal string). The archive uses consecutive directories
   `001`, `002`, etc., each containing `events.json`, `checkpoint.json`,
   and `signature.bin`. Use an operator-controlled directory containing
   reviewed regular files, not an untrusted extracted bundle. For larger
   archives, retain explicit start and terminal anchors for each segment.
4. Verify every page by restoring to a disposable location, operating only on
   approved local evidence:

   ```sh
   node --import tsx scripts/verify-audit-archive.ts retained-start.json retained-terminal.json archive
   ```

   The verifier reads one bounded page at a time. It produces no success
   summary unless signatures, succession, and both terminal fields match. It
   reports only page/event totals and terminal data. Restore validation does
   not write to the database or prove a remote store has kept enough history.

Offline qualification covers two pages prepared, signed by a disposable
external key, retained and restored, plus malformed input, a private-key
input rejection, repeated/reordered/changed pages and truncated archives.
This does not enroll a witness, operate a retention store, or prove provider
logging or actual independent custody. Keep those separate acceptance gates.
