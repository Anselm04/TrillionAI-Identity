# Identity engineering progress and TestLab handover

Identity remains the embedded Supabase-backed component. Use the
[current requirement register](current-requirements.json) for all 135 stable
IDs, the [engineering checkpoint](engineering-checkpoint.json) for individual
reviews, and [acceptance evidence](identity-acceptance-evidence.md) for
historical executions. This handover records the source trace for the requested
closeout areas and the work performed after that checkpoint.

## Revision and inventory

The preserved machine-readable checkpoint is pinned to
`03dd8190617811a9d9aaa5e4ef7d8fc8d4509d3e`. It contains 25 implemented,
37 provider-delegated and 31 partial records, with 42 awaiting a first
structured review. Seven source reviews were added without replacing earlier records. Zero records had confirmed absence. New migrations and
shared files trigger conservative refresh flags in the evidence tooling.
An indexed inventory was regenerated for configuration candidate
`888fc093428dce52b3127ec028796705e3cd4a20`, covering 426 blobs and 30
directories. The previous requirement reviews were retained at their pinned
revision to preserve the provenance of earlier test results.

To resume, use `python3 scripts/engineering-evidence.py status` for active
requirements and refresh flags, `queue` for first-pass investigations,
and `search '<symbol>' <directory>` for pinned source. Use
`git ls-tree -r --full-tree HEAD` for the current tracked file inventory.
The next evidence action is to update ID-070, ID-101, ID-041 and ID-128
against the qualified commits below, then reconcile the first-review queue
by the component scopes in the [completion protocol](completion-protocol.md).

## Scope trace

| Area and IDs | Source, status and evidence |
| --- | --- |
| Registration and verification, 001, 003, 016–019, 021, 024 | Provider-delegated email signup, resend and verification in `backend/src/server.ts`, `web/src/identity-auth-client.ts` and `flutter/lib/trillionai_identity.dart`. [Disposable registration evidence](api-signup-resend-qualification.md). The web and Flutter phone SDK fixtures exercise signup, SMS initiation and redemption contracts. Configured SMS delivery and signed products remain external. |
| Supported sign-in methods, 004–007, 025, 026, 032, 065 | Email/password, email link and code, passkey, enabled social providers and SAML entry points already exist. See `web/src/identity-auth-client.ts`, `flutter/lib/trillionai_identity.dart`, `flutter/lib/identity_native_passkeys.dart` and their SDK tests. Provider/SAML consent and production callbacks depend on enabled providers and product configuration. [Mounted passkey evidence](passkey-browser-qualification.md). |
| Password recovery and change, 058–060, 072, 101 | `backend/src/server.ts` routes `/auth/forgot` and `/auth/change-password`, `web/src/recovery-callback.ts`, and Flutter SDK password flows reuse provider verification. [Disposable recovery](password-recovery-qualification.md) and [current-password change](current-password-change-qualification.md) evidence. Hosted notice templates and delivery are external. |
| Session management, access-token validation and rotation, 034–038, 043–045, 048–050 | `backend/src/guards.ts`, `backend/src/session-id.ts`, `backend/src/refresh-session-guard.ts` and the existing Supabase SDKs bind the verified account and active session. [Session scope](session-scope-qualification.md), [expiry](session-expiry-qualification.md) and [browser tabs](browser-tab-sync.md) evidence. Operating timeouts and product-wide enforcement require host acceptance. |
| Session revocation and independent forced logout, 046, 106 | Account session inventory and owner customer revocation are separate from password recovery. See `supabase/migrations/20261123000006_identity_session_revoke_atomic_audit.sql`, `20261202000001_identity_owner_customer_session_revocation.sql` in the same directory, and `scripts/test-session-atomic-audit.sql` and `scripts/test-owner-customer-session-revocation.sql`. Production bearer consumers need the active-session contract. |
| MFA and privilege, 065, 069, 071, 072, 133 | Server authorization derives role and assurance from verified provider state in `backend/src/guards.ts`, `backend/src/authz.ts` and `backend/src/mfa.ts`. [Step-up evidence](api-owner-stepup-qualification.md). Web and Flutter factor selection is only a client presentation layer. |
| Role permissions and tenant/account isolation, 112, 113, 116, 133–134 | Scoped membership, invites and service credentials in `backend/src/organisation.ts`, `backend/src/server.ts` and `supabase/migrations/20261113000001_identity_organisations.sql`. [Tenant qualification](api-tenant-qualification.md) and [credential fixture](service-credential-qualification.md). Real consumer tenancy remains a product acceptance dependency. |
| Privileged password reset, 101, 106 | The owner-assisted customer flow authorizes and audits the request before calling provider recovery. See `supabase/migrations/20261202000002_identity_owner_password_recovery.sql` and `scripts/test-owner-password-recovery.sql`. The customer proves receipt of the provider email and chooses their password. |
| Security-change invalidation, 044–046, 060, 069, 070, 106 | Guarded password change checks global logout or confirms an empty provider session inventory. Non-owner lost-factor reset removes the scoped TOTP factors and old sessions transactionally. See `supabase/migrations/20261203000003_identity_confirm_session_revocation.sql` and `20261130000007_identity_recovery_reset.sql` in the same directory. [Password and security notice evidence](security-notifications.md). |
| Owner recovery governance, self-approval prevention and credential lifecycle, 070, 101 | The separate owner proof requires two independently held keys and single-use consumption. The new operator functions add initial enrollment, expected-generation rotation and revocation, and challenge issuance with transactional audit. See [lifecycle evidence and procedure](owner-recovery-lifecycle.md), merge `77ac7a8a44ba9d2fda6fa2b85a0a9eda3d34e1c0`. All-factor-loss replacement remains an engineering gap. Current owner-only recovery paths still deny that case. |
| OAuth PKCE, managed clients and revocation, 029, 032, 083, 127, 134 | `sdk/typescript/oauth.ts`, `backend/src/managed-oauth-provider.ts`, and `supabase/migrations/20261130000001_identity_managed_oauth.sql`. [Disposable managed OAuth and consent evidence](managed-oauth-local-qualification.md). Actual registered origins, callbacks and client rollout remain external. |
| Native callbacks and cross-product embedding, 040, 049, 127, 130 | `flutter/lib/auth_callbacks.dart`, `flutter/lib/trillionai_identity.dart`, `web/src/IdentityAuth.tsx`, `sdk/typescript/oauth.ts` and `scripts/generate-native-auth-associations.py`. Product teams own verified domain association files, signing identities, and application configuration. See the [embedding instructions](../../README.md). |
| Account deletion and export governance, 100, 121–123 | `backend/src/account-lifecycle.ts`, `backend/src/deletion.ts`, and `supabase/migrations/20261130000002_identity_product_erasure_barrier.sql` implement fail-closed checks and verified product erasure receipts. [Deletion evidence](api-account-deletion-qualification.md). Product-owned mapping, cleanup, retention, billing and export evidence remain external. |
| Audit controls, 085–087, 131 | `backend/src/required-audit.ts`, `backend/src/audit-checkpoint.ts`, and `supabase/migrations/20261203000002_identity_audit_capture.sql`. [Independent checkpoint verification](audit-checkpoint-01.md) and [provider reconciliation](provider-audit-reconciliation.md) exist. Live evidence requires an approved independent witness and authorized provider records. |
| Rate limits, abuse protection and failure behavior, 022, 027, 041–042, 057, 073–076, 079, 081, 083, 129 | `backend/src/shared-rate.ts`, `backend/src/passwordless.ts`, `backend/src/server.ts` and disposable quota SQL. [Origin qualification](browser-origin-qualification.md). Shared production quota configuration and provider-level protection need host evidence. The [CAPTCHA transport](provider-captcha.md) carries a host proof to Supabase. Product challenge rendering and verification with the chosen provider remain open. The wider abuse-control items still require scoped review. |
| Configuration validation, 040, 041, 084, 128 | `backend/src/config.ts`, `backend/test/config-boundaries.test.mjs`, and `backend/test/browser-origin.test.mjs`. [Configuration evidence](backend-url-configuration.md) documents the malformed URL and invalid allowlist defects and their fix. Actual independent environments and secret provenance remain external. |

## Engineering status

PRs [#211](https://github.com/Anselm04/TrillionAI-Identity/pull/211),
[#212](https://github.com/Anselm04/TrillionAI-Identity/pull/212),
[#213](https://github.com/Anselm04/TrillionAI-Identity/pull/213) and
[#215](https://github.com/Anselm04/TrillionAI-Identity/pull/215) landed during
the session. They cover an optional account-scoped policy receipt API,
disposable provider verification, private export and evidence. Approved
document text and product presentation are external activation inputs.

PR [#214](https://github.com/Anselm04/TrillionAI-Identity/pull/214) passed all
five engineering CI jobs and merged. Main's
[validation run](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/47486404734)
passed. Local owner recovery verification included the previous and new
disposable PostgreSQL fixtures and all 14 proof and transaction tests.

PR [#216](https://github.com/Anselm04/TrillionAI-Identity/pull/216) covers the
configuration fix and merged at `264a4153e421a37320f1702c0554dd51009c7be1`. All five PR CI jobs passed. Local results were 78 backend offline tests and 145
backend unit and contract tests passed, with typecheck and production build.
The test environment required loopback and child-process access. Retry with
those permissions produced the recorded results.

Engineering completion is open. For the owner all-factor-loss case,
Supabase's existing enrollment API requires AAL2 while a verified factor
remains. A password-only replacement window would violate the approved
security boundary. Complete a verified factor replacement path with
independent approval before activating the ceremony. Custodian approval,
enrollment, migration rollout and independent audit retention are owner
actions, as detailed in the lifecycle runbook.

Use the [TestLab boundary and preflight](testlab-identity-boundary.md) and
[local qualification instructions](../LOCAL_QUALIFICATION.md) for candidate
qualification. Full TestLab qualification also needs the remaining source
evidence, authorized provider test configuration, approved signed Android
and iOS builds with associated domains, and product-owned lifecycle
evidence. Hosted rollout and production readiness remain pending.
