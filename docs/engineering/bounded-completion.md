# Bounded Identity completion

Baseline: c4c0ba9a09d5aa7872cb74907ca1da2424b04d53. The existing current-requirements.json and focused reviews remain the authoritative 135-ID register. This is a continuation ledger, not a new requirements register. Historical RC2 counts must not be presented as current coverage without reconciliation.

| ID | Merged evidence | Remaining source work / boundary |
|---|---|---|
| ID-080 | #436–440 | Local source reconciled: signed feed intake, serial polling, and default-off response policy exist. Approved real feed, correlation and activation remain external. No further local implementation identified. |
| ID-124 | #441, #442, #445, #447 | Local source reconciled: independent evidence intake, revocation, bounded retention and capability guard exist. Approved legal/issuer policy and actual product enforcement remain external. No further local implementation identified. |
| ID-105 | #448, #450, #451, #453 | Merged: administrative authorization, atomic preparation, asset freeze, session revocation, readiness and cancellation. Do not reimplement. Final administrative execution is not enabled; external cleanup/freeze guarantees and a race-safe provider deletion contract remain outstanding. |
| ID-033 | Existing Web and Flutter SAML SDK | Existing SAML client implementation retained. LDAP bridge selection, metadata, directory mapping and compatibility are external dependencies; no approved bridge supplied. |
| ID-061 | Existing canonical provider | Current password change, reuse-of-current-password denial, expiry and risk controls already exist. Historical reuse prevention remains unsupported by the inspected canonical provider contract; do not implement a parallel password store. |
| ID-064 | Existing provider MFA | Existing TOTP and optional customer SMS plus first-factor email OTP retained. Native email second factor remains unsupported by inspected provider; never relabel email OTP or fabricate AAL. |

Sequence: preserve all merged functionality. Do not reopen completed substeps. Only proceed on a specifically demonstrated unresolved implementation gap with an approved provider contract or external dependency; distinguish external configuration from local source work. Do not expand the 135 IDs. Record implementation status separately from qualification and activation, with exact source and CI evidence. Unsupported or externally dependent features remain explicitly open/disabled rather than falsely marked complete. Hand off independent qualification to TestLab once the in-scope source engineering has been resolved. No new optional capabilities, no paid services, no production deployment, no changes to other products.

Superseded PRs #443, #444, #446 closed after equivalent replacement merges; #450 and #451 merged after five successful CI jobs each. Preserve all merged code.

## Closeout evidence — 6 December 2026

Source inspected at main `e43bfc216e7e91a29a38657f836862274f898913`:
- ID-080: `backend/scripts/import-breach-evidence.ts` (blob 9675e5c96dbcf1b5c45be1f42572c7e7791136dc), `backend/src/breach-monitor.ts` (dac129ad2f1ec5c55f73669a041203276a4f0796), `supabase/migrations/20261206120031_identity_breach_response_policy.sql` (8feb10d079c7697b8337334e4793589f64a5ce48). The monitor invokes the bounded feed poller serially; response policy is operator-only and defaults to evidence-only. Existing fixtures are retained.
- ID-124: `backend/scripts/import-guardian-evidence.ts` (3eb269fcaca23721e7295fe227fe73ae5c498f70), `supabase/migrations/20261206120033_identity_bound_eligibility_retention.sql` (f8c533ae2f79d3a5e3ab31cbecb7ec176677a6d4), `supabase/migrations/20261206120034_identity_child_product_access.sql` (a6f08949e8fcc34669e1f8556e903e2bc7d6224c). Product capability checks require an active session and matching unexpired, unrevoked eligibility decision. This is not a claim that consuming products enforce the check.
- ID-061 and ID-064: inspected Supabase Auth reference `de07a71a7245e11076c5cc385afd6cd55b71ef76`, specifically `internal/api/user.go`, `internal/hooks/v0hooks/v0hooks.go`, and `internal/models/factor.go`. Current-password comparison and verification-attempt hook are not canonical password-history enforcement. Native factors in this reference do not include email MFA. Both remain explicitly unsupported rather than implemented insecurely.
- ID-033: existing focused review identifies configured SAML as the integration boundary; no approved LDAP bridge metadata or directory mapping is supplied. Remains external-dependent, not declared implemented.
- ID-105: PR #453 head `7893da0096ea2d7eec54837a8aa764b79ebdc017` passed all five existing offline CI jobs ([run 47617277832](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/47617277832)). Atomic preparation and local readiness were subsequently merged with cancellation safeguards in PR #453. External cleanup/freeze guarantees and provider-supported final execution remain unresolved; no destructive execution is enabled.

The CI receipt applies to its exact tested revision, not subsequent documentation commits. The original 135-ID register and unresolved classifications are preserved. No new requirement or completion percentage is asserted.

## Merged baseline correction

Main `988af7ad1c56c8f6a34feac8b9a88729f8769c21` contains PR #453, whose final head `a3db16c3b6d6db7b8eb68d2712c0cf457652e6c9` passed CI run 47617864775. Main CI run [47618424869](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/47618424869) succeeded on that exact main revision. Existing evidence for the four unresolved IDs was reconciled against the current main tree and source. No change to acceptance scope or assertion that unsupported capabilities are complete. No repeat implementation of the merged preparation, cancellation, MFA, password change or SAML pathways.

## Historical Generation 1.0 checkpoint — 15 December 2026

The owner has since lifted the engineering freeze. See the [current review status](../GEN1_GENERATED_PRODUCT_ASSURANCE.md#generation-10-engineering-review-reopened).

Scoped source audit of main `5486afbb6a4fe7d6020c20ac84d8172e733c2017` found no further in-scope source defect. Pull requests #454, #455, #456, and #457 are on this revision. #454–#456 complete the local administrative-erasure contract through reservation and signed finality verification. `finalizeUnderFence` still has no installed provider adapter. #457 coalesces one in-process refresh for the same credential and does not return another caller's tokens.

ID-033 LDAP, ID-061 canonical password history, ID-064 email second factor, ID-080 live feed correlation, ID-105 provider deletion, and ID-124 approved legal policy remain external. They are not open local implementation. SSA-69 delegation and SSA-70 post-quantum migration are not added.

Independent mathematical verification, multi-tenant capacity qualification, and production qualification are handed to TestLab in `docs/GEN1_TESTLAB_QUALIFICATION_HANDOVER.md`. Do not reopen the 135-ID focused reviews solely because their pins predate this revision.

