# Identity engineering and TestLab handover

Historical record. The pin below is not the Generation 1.0 source freeze. Use
[`docs/GEN1_TESTLAB_QUALIFICATION_HANDOVER.md`](../GEN1_TESTLAB_QUALIFICATION_HANDOVER.md).

The pinned source candidate is
[`0b0008236fd6b63997ad8a14aee310932d091f52`](https://github.com/Anselm04/TrillionAI-Identity/commit/0b0008236fd6b63997ad8a14aee310932d091f52).
The [requirement register](current-requirements.json) links all 135 baseline
IDs to source and verification. The [deterministic Git index](engineering-checkpoint.json)
pins the complete source tree, and the [batch checkpoint](rc2-engineering-checkpoint.json)
records engineering results and exact continuation points. Earlier evidence
remains in Git and in the review records' historical execution fields.

## Merged engineering

| Merge | Source capabilities |
| --- | --- |
| [#429](https://github.com/Anselm04/TrillionAI-Identity/pull/429) | Customer username sign-in, provider-backed customer recovery codes, password lockout and suspicious-session audit. [Integration](optional-credential-controls.md) |
| [#431](https://github.com/Anselm04/TrillionAI-Identity/pull/431) | Jurisdiction-configurable age and guardian eligibility, enterprise password expiry, reversible customer deactivation and soft deletion, and bounded retention. [Integration](customer-account-governance.md) |
| [#432](https://github.com/Anselm04/TrillionAI-Identity/pull/432) | Trusted-device proof, independent consenting recovery contacts, verified compromise-evidence intake and signed bulk migration through ordinary verified signup. [Device and recovery integration](trusted-devices-and-breach-evidence.md), [migration operator procedure](offline-account-migration-preflight.md) |

The revised capability controls remain off until approved configuration.
Privileged TOTP, independent owner recovery, tenant access checks and
customer-asset deletion safeguards continue through the existing guards.
Bulk migration admits approved subjects to ordinary verified signup and
preserves existing product entitlement and account-linkage checks.

## Engineering decision

The register contains 85 implemented, 35 provider-delegated, three partial,
three confirmed-missing and nine currently inapplicable requirements with
zero unreviewed or stale IDs. Of the final 18, 12 now have delivered source
implementations. The 21 previous evidence items were reconciled. Twelve have current engineering fixtures. The other nine now also have
recorded exact-candidate disposable reruns. Independent installed-product
qualification remains pending.

Local engineering for the verified interfaces and policies is complete
within their documented boundaries. Overall engineering completion remains
open for these six capabilities:

| Requirement | Current boundary and required input |
| --- | --- |
| ID-033, LDAP | Configured SAML continues to work. Direct LDAP needs an approved directory-to-SAML bridge, metadata and directory/tenant mapping. |
| ID-061, Password history | The pinned Auth provider lacks a pre-write password history contract that covers password changes, recovery, administration and direct SDK writes. Canonical enforcement is necessary before retaining any password history. |
| ID-064, Email MFA | The provider's email OTP is first-factor proof. A supported issuer-verified email second factor is required. |
| ID-080, Credential breach monitoring | The audited intake processes an approved signal once for the exact account. An authorized external feed, identity correlation and response policy are needed for continuous monitoring. |
| ID-105, Administrative deletion | Arbitrary administrative erasure remains denied. The owner must establish independent destructive authority, subject-specific authorization, product and billing cleanup guarantees, and protection from concurrent asset grants. |
| ID-124, Child protection | Identity verifies configured adult/guardian eligibility on signup and active access. Product-specific protections, applicable policy, independently validated guardian evidence and retention must be supplied by the approved legal and product owners. |

Owner custody enrollment and hosted activation remain pending. Use the
[owner recovery procedure](owner-recovery-lifecycle.md) for independently
approved enrollment and an authorized incident rehearsal.

## Verification and TestLab

See the [exact-candidate disposable Auth reruns](rc2-disposable-auth-evidence.md)
for targeted evidence recorded after the initial RC2 checkpoint.

The candidate ran the five mandatory engineering jobs on its exact Git
revision. The backend checks cover typed API boundaries and synthetic
account, recovery and device fixtures. PostgreSQL runs the real opt-in
migrations against disposable provider-shaped data. Web, OAuth SDK and
Flutter checks also ran. Four disposable provider runs in [PR #430](https://github.com/Anselm04/TrillionAI-Identity/pull/430)
provide separately pinned prior evidence for verification, resend, domain
policy, password hashing and salting, and email templates. Current CI
test receipts and retained historical executions identify their scope in
each review. [Candidate CI](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/47592918286)

The [machine-readable TestLab backlog](testlab-qualification-backlog.json)
retains coverage for all 135 IDs. It includes cross-product and native
integration, hosted providers, recovery, security, capacity and resilience.
The enabled consumer build in [PR #254](https://github.com/Anselm04/TrillionAI-Identity/pull/254)
remains assigned to the TestLab phase. TestLab's Supabase Flutter pin and
toolchain require separate consumer changes. See the
[compatibility handover](testlab-identity-boundary.md#testlab-integration-handover).

The candidate is available for independent qualification of its implemented
scope. Hosted policy checks, native device acceptance and production
qualification remain pending.
