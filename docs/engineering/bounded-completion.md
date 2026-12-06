# Bounded Identity completion

Baseline: c4c0ba9a09d5aa7872cb74907ca1da2424b04d53. The existing current-requirements.json and focused reviews remain the authoritative 135-ID register. This is a continuation ledger, not a new requirements register. Historical RC2 counts must not be presented as current coverage without reconciliation.

| ID | Merged evidence | Remaining source work / boundary |
|---|---|---|
| ID-080 | #436–440 | Local source reconciled: signed feed intake, serial polling, and default-off response policy exist. Approved real feed, correlation and activation remain external. No further local implementation identified. |
| ID-124 | #441, #442, #445, #447 | Local source reconciled: independent evidence intake, revocation, bounded retention and capability guard exist. Approved legal/issuer policy and actual product enforcement remain external. No further local implementation identified. |
| ID-105 | #448, #450, #451 | Finish one coherent safe deletion preparation/execution workflow using existing product/billing hooks and approvals. No duplicate approval mechanisms. Preserve fail-closed boundaries; no actual deletion. External cleanup/freeze guarantees must be proven before activation. |
| ID-033 | Existing SAML SDK | Determine and implement only missing approved directory-to-SAML integration contract; no second authentication authority. Live directory/bridge configuration external. |
| ID-061 | Existing canonical provider | Inspect pinned provider write paths; only implement canonical password history if enforceable on every write. Never store history without enforceability or claim SDK-only checks are canonical. |
| ID-064 | Existing provider MFA | Inspect pinned provider factor issuance; no first-factor OTP relabeling or fabricated AAL. Implement only supported issuer-backed second factor or document exact provider dependency. |

Sequence: complete ID-105 as one batch, then remaining three source gaps as coherent batches; reconcile ID-080/124 without repeating completed work. Do not expand the 135 IDs. Record implementation status separately from qualification and activation, with exact source and CI evidence. Unsupported or externally dependent features remain explicitly open/disabled rather than falsely marked complete. Hand off independent qualification to TestLab once the in-scope source engineering has been resolved. No new optional capabilities, no paid services, no production deployment, no changes to other products.

Superseded PRs #443, #444, #446 closed after equivalent replacement merges; #450 and #451 merged after five successful CI jobs each. Preserve all merged code.

## Closeout evidence — 6 December 2026

Source inspected at main `e43bfc216e7e91a29a38657f836862274f898913`:
- ID-080: `backend/scripts/import-breach-evidence.ts` (blob 9675e5c96dbcf1b5c45be1f42572c7e7791136dc), `backend/src/breach-monitor.ts` (dac129ad2f1ec5c55f73669a041203276a4f0796), `supabase/migrations/20261206120031_identity_breach_response_policy.sql` (8feb10d079c7697b8337334e4793589f64a5ce48). The monitor invokes the bounded feed poller serially; response policy is operator-only and defaults to evidence-only. Existing fixtures are retained.
- ID-124: `backend/scripts/import-guardian-evidence.ts` (3eb269fcaca23721e7295fe227fe73ae5c498f70), `supabase/migrations/20261206120033_identity_bound_eligibility_retention.sql` (f8c533ae2f79d3a5e3ab31cbecb7ec176677a6d4), `supabase/migrations/20261206120034_identity_child_product_access.sql` (a6f08949e8fcc34669e1f8556e903e2bc7d6224c). Product capability checks require an active session and matching unexpired, unrevoked eligibility decision. This is not a claim that consuming products enforce the check.
- ID-061 and ID-064: inspected Supabase Auth reference `de07a71a7245e11076c5cc385afd6cd55b71ef76`, specifically `internal/api/user.go`, `internal/hooks/v0hooks/v0hooks.go`, and `internal/models/factor.go`. Current-password comparison and verification-attempt hook are not canonical password-history enforcement. Native factors in this reference do not include email MFA. Both remain explicitly unsupported rather than implemented insecurely.
- ID-033: existing focused review identifies configured SAML as the integration boundary; no approved LDAP bridge metadata or directory mapping is supplied. Remains external-dependent, not declared implemented.
- ID-105: PR #453 head `7893da0096ea2d7eec54837a8aa764b79ebdc017` passed all five existing offline CI jobs ([run 47617277832](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/47617277832)). Atomic preparation and local readiness are implemented on the branch, not merged. External cleanup/freeze guarantees and provider-supported final execution remain unresolved; no destructive execution is enabled.

The CI receipt applies to its exact tested revision, not subsequent documentation commits. The original 135-ID register and unresolved classifications are preserved. No new requirement or completion percentage is asserted.
