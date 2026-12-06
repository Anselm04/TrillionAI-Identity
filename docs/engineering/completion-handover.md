# Identity engineering and TestLab handover

The embedded Identity source candidate is
[`e35c9b44f815316b138fc38bad71dc5669f42b10`](https://github.com/Anselm04/TrillionAI-Identity/commit/e35c9b44f815316b138fc38bad71dc5669f42b10).
See the [source register](current-requirements.json),
[deterministic Git tree and prior review archive](engineering-checkpoint.json),
and [machine-readable TestLab backlog](testlab-qualification-backlog.json).
The source candidate excludes the subsequent evidence-only packaging commit.

The register retains all 135 baseline IDs. Each row links to its active
requirement-to-source review with revision, line ranges, applicable provider
boundary and verification. No independently approved additions were located
in the current issue, register or merged inventory. Preserve the stable IDs if
further capabilities are approved under the direction in
[issue #124](https://github.com/Anselm04/TrillionAI-Identity/issues/124).

The current structured reviews cover 135 of 135 IDs. They identify 74
implemented and 34 provider-delegated requirements, 12 partial requirements,
six with confirmed missing capability, and nine currently inapplicable to
the supplied Identity source and configuration. The register records the
owner or provider decision for each open source capability. It separates
additional targeted evidence from source implementation and independent
TestLab acceptance.

## Source changes and engineering evidence

- The database and both client receipts withhold incomplete sign-in history.
  The exact caller and complete HTTP response remain prerequisites.
  [PR #424](https://github.com/Anselm04/TrillionAI-Identity/pull/424),
  [PR #426](https://github.com/Anselm04/TrillionAI-Identity/pull/426),
  [ID-086](focused-reviews/ID-086.json).
- Web and Flutter support default-off guest signup and pending verified
  conversion. The protected API continues to reject guest credentials.
  [PR #425](https://github.com/Anselm04/TrillionAI-Identity/pull/425),
  [guest integration](guest-account-boundary.md).
- The embedded SDKs support optional customer SMS MFA. The backend checks
  provider-issued phone assurance and preserves existing TOTP plus fresh
  privileged TOTP requirements. [PR #427](https://github.com/Anselm04/TrillionAI-Identity/pull/427),
  [SMS integration](customer-sms-mfa.md).
- The five engineering jobs on the source candidate passed. They cover the
  backend build and security regressions, web build and tests, Flutter analysis
  and tests, the OAuth SDK, and disposable PostgreSQL migration and recovery
  fixtures. The local SMS batch also passed the 16 selected HTTP/SDK tests,
  backend typecheck and web build. The two local guest tests and web build
  passed. [Candidate CI](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/47588995034).
- All 20 local evidence-tooling regressions passed with
  `python3 scripts/test-engineering-evidence.py`.

Use `python3 scripts/engineering-evidence.py validate`, `status` and `queue`
for exact current traceability and pending checks. Retrieve the prior focused
execution at the historical reference given in each refreshed row. A CI result
applies to the test files actually selected by that workflow. Independent
qualification remains pending.

## Owner and provider decisions

The registered optional username, KYC, QR sign-in, direct LDAP, push approval
and SCIM contracts require the scope and operating choices listed against
IDs 002, 023, 026, 031, 033, 066, 094 and 115. Existing supported sign-in and
configured SAML routes remain available. The source register retains their
individual evidence and applicability rather than removing their IDs.

| IDs | Open capability and required input |
| --- | --- |
| 014, 124 | Approve age rules, guardian proof, child-account authorization and retention by applicable jurisdiction. |
| 047, 068, 074, 095 | Approve trusted-device, recovery-code, account-wide lockout and secondary recovery-contact policies. Provider support and privileged TOTP remain boundaries. |
| 061, 062, 064 | Define the password history and expiry policies and canonical provider enforcement. Email MFA requires a provider-supported second-factor contract. |
| 077, 080 | Supply approved telemetry and the suspicious-success and breach signal, response and delivery policies. The existing repeated-denial signal is available. |
| 098, 105, 108, 109, 123 | Supply authority and contracts for voluntary suspension, administrative deletion, account migration, soft deletion and operating retention. Existing suspension, permanent deletion and mapping preflight evidence remains traceable. |

**Engineering completion remains open** while these approved inventory items
require documented decisions, provider contracts or targeted evidence. The
candidate is pinned for independent qualification of its implemented scope.
Its production qualification is pending.

## External activation and qualification

1. Approve independent owner recovery custody and operator enrollment. Apply
   the migration in the authorized project and rehearse replacement, expiry,
   revocation and incident holds using the
   [operator procedure](owner-recovery-lifecycle.md).
2. Configure the approved Auth project, including sender/DNS, callback and
   association allowlists, CAPTCHA, optional guest and SMS controls, provider
   policies, shared rate protection, secrets and alert routing.
3. Qualify installed web, backend and signed Android/iOS integrations against
   the candidate. Product owners provide tenant grants, lifecycle inventories
   and signed receipts, retention, billing mappings and authorized test access.
4. Resolve the TestLab consumer's Supabase Flutter constraint and toolchain
   under separate authorization, verify protected PKCE storage, and rerun the
   enabled build pinned to the Identity candidate. [PR #254 handover](testlab-identity-boundary.md#testlab-integration-handover).
5. Use the [TestLab queue](testlab-qualification-backlog.json) for security,
   recovery, usability, scalability and fault-injection qualification. Retain
   test outcomes with environment and source revisions. Audit follows the
   independent TestLab phase.
