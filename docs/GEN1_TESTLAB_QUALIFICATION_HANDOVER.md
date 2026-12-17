# Generation 1.0 — TestLab qualification handover

Identity source engineering for the locked Generation 1.0 acceptance scope is frozen. This document is the handover. It is not a TestLab result and not a production-ready claim.

## Product and revision

- Repository: `Anselm04/TrillionAI-Identity`.
- Security repository name: `TrillionOS-Security`. Do not integrate Identity into AppForge. Do not rename the security repository.
- Reviewed implementation revision: `3ba2ca10abb95aecb7b3164b58cb3a642f089fcf`. The earlier reconciliation pin `5486afbb6a4fe7d6020c20ac84d8172e733c2017` stays historical.
- Reviewed CI: [Identity offline validation run 49905919145](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/49905919145) succeeded for `backend`, `web`, `oauth-sdk`, `flutter`, and `postgres-recovery`. Earlier run [49268191777](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/49268191777) remains the historical reconciliation run.
- Last functional merge: [#460](https://github.com/Anselm04/TrillionAI-Identity/pull/460) at `3ba2ca10abb95aecb7b3164b58cb3a642f089fcf`. Earlier functional merge [#457](https://github.com/Anselm04/TrillionAI-Identity/pull/457) at `f9eca98686faade5863647035797caddfa8d3da8` stays historical.
- Acceptance authority: `docs/GEN1_GENERATED_PRODUCT_ASSURANCE.md` (AF-SA-16) and `docs/SOFTWARE_SAFETY_ASSURANCE_REQUIREMENTS.md` (SSA-34–37, SSA-69–71, SSA-95–96).
- Historical 135-ID register: `docs/engineering/current-requirements.json`, still pinned to `0b0008236fd6b63997ad8a14aee310932d091f52`. Do not treat that pin as this freeze.
- Freeze commit and its CI are recorded below. Do not start new Generation 1.0 feature work.

## Freeze commit evidence

- Restored freeze pin: merge of [#460](https://github.com/Anselm04/TrillionAI-Identity/pull/460), `3ba2ca10abb95aecb7b3164b58cb3a642f089fcf`.
- Main CI on that revision: [run 49905919145](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/49905919145) succeeded for `backend`, `web`, `oauth-sdk`, `flutter`, and `postgres-recovery`.
- Earlier source freeze: merge of [#458](https://github.com/Anselm04/TrillionAI-Identity/pull/458), `8fc97a8c0a442d13dc30190bd63010b96243f6eb`.
- Pull-request head `b9def122d9e2b3cb48da87fdfc7f491a7fd2a0c6` CI: [run 49503203989](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/49503203989) succeeded for `backend`, `web`, `oauth-sdk`, `flutter`, and `postgres-recovery`.
- Main CI on the earlier freeze merge: [run 49503549523](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/49503549523) succeeded for the same five jobs.
- A later commit may record this paragraph. It is not a new source revision and does not reopen Generation 1.0 engineering.

## What source engineering already contains

Use the existing modules. Do not rebuild them inside TestLab or AppForge.

| Area | Authoritative source |
| --- | --- |
| Embeddable clients | `web/src/IdentityAuth.tsx`, `web/src/identity-auth-client.ts`, `flutter/lib/trillionai_identity.dart` |
| Sessions, refresh, revocation | `backend/src/server.ts`, `backend/src/refresh-single-flight.ts`, `backend/src/guards.ts`, `backend/src/checked-session-inventory.ts` |
| Assurance and recovery | `backend/src/authz.ts`, `backend/src/mfa.ts`, `backend/src/owner-recovery-proof.ts`, `supabase/migrations/20261206120000_identity_owner_factor_replacement.sql` |
| Tenant and service credentials | `supabase/migrations/20261113000001_identity_organisations.sql`, `backend/src/service-credentials.ts` |
| Customer deletion and admin erasure fence | `backend/src/admin-erasure-execution.ts`, `backend/src/admin-erasure-finality.ts` |
| Eligibility evidence | `backend/src/guardian-evidence.ts`, `supabase/migrations/20261206120034_identity_child_product_access.sql` |
| Breach intake | `backend/src/breach-feed.ts`, `backend/src/breach-monitor.ts` |

## Qualify independently — do not treat Identity CI as this evidence

- Mathematical / formal verification.
- Multi-tenant capacity and fairness under concurrent load. No scale claim without measurement. Existing PostgreSQL quota tests are engineering fixtures, not a capacity qualification.
- Production qualification: hosted provider delivery, signed-device acceptance, live mail and SMS, physical authenticators, configured legal and product retention, and an authorized provider deletion adapter. No such adapter is installed.
- Execute against an immutable checkout of the frozen revision. Missing mappings stay untested.
- Owner custody enrollment, an approved LDAP bridge, canonical password history, and an issuer-verified email second factor remain external. Do not relabel email OTP as MFA or add a second password store.

## Out of scope for this handover

- No paid infrastructure, production deployment, or live provider mutation.
- No AppForge integration and no change to other product repositories.
- Issue #124 remains the historical owner-direction issue. It is not a new implementation queue.
- ComplxAI and Kaseya Datto capability comparison stays deferred.

## Passwordless email registration — not a TestLab result

Source engineering can request a provider email code for a new customer without a password or mobile number. That is not a live qualification.

| Check | Result |
| --- | --- |
| Live transactional email delivery | NOT_EXECUTED |
| Delivery latency | NOT_EXECUTED |
| Large-scale concurrent registration | NOT_EXECUTED |

No mailbox was sent a code. No latency or concurrency figure is recorded because none was measured. Do not invent those results.


## Investigation on 17 December 2026

Identity main `962dfff99a6f98033107bb53a7853a6b64e9f780` (merge of pull request #461) passed Identity offline validation [run 49906798333](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/49906798333). No Identity compilation, test or passwordless source defect was reproduced in this pass.

The 10:10 NZDT `Build failed` notification is not an Identity workflow result. Its original command, repository and revision were not present in Identity logs or in the later workspace log that starts at `2026-12-17T00:28:28Z`. That notification stays unresolved. It is not reclassified as a pass because Identity CI passed.

Live email delivery, latency and large-scale registration remain `NOT_EXECUTED`.
