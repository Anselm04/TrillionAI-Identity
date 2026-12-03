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
