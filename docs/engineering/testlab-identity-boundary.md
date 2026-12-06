# TestLab and Identity provider boundary (130)

This read-only compatibility fixture imports TestLab's existing server
authorization module from revision
`9ebf3f01949926a23ebe6a69f3129ff8324349cb`. The module must match the
checked-in source at that revision (blob
`03274e4b8beb5b9e0eaac17ed8112b3bafdb06b5`). No TestLab source or configuration
in its repository is edited. The test independently calls disposable
Supabase Auth; the TestLab mock-provider tests are separate. Inspected the
commercially supported, MIT-licensed provider revision
`de07a71a7245e11076c5cc385afd6cd55b71ef76`, signup role assignment in
`internal/api/signup.go` (`7399723da1b9dc64397089d81a1bcb3d6bb7a12c`)
and token issuance in `internal/tokens/service.go`
(`6cf445cf119011a036cf8e3166329918aa91cceb`), as referenced in AGENTS.md.
No provider code was copied.

Use the [pinned local provider setup](email-change-qualification.md).
Point `TESTLAB_FIXTURE_ROOT` at that exact local TestLab checkout and run
`bash scripts/qualify-email-change-loopback.sh --include-testlab-boundary`.
The fixture provider issues ordinary authenticated-role bearer tokens
for verified synthetic accounts. The actual TestLab authorization module
uses that provider and refuses an ordinary session without the required
MFA and a separate account with no TestLab grant. Real provider-verified
TOTP admits the configured member, for its one granted project and
read permission only.

This is read-only source compatibility across the server authorization
boundary, not a TestLab start-to-finish test. TestLab's committed Flutter
dependency still pins an older Identity commit. The current candidate's
Flutter compatibility, rendered browser, signed devices, configured product
callbacks and real product acceptance remain open. No real product access,
tenancy, provider or infrastructure was changed.

## Embedded TestLab web build: exact Identity candidate

The TestLab platform workflow at TestLab
`9ebf3f01949926a23ebe6a69f3129ff8324349cb` compiles its committed SDK pin and does
not turn on `TESTLAB_IDENTITY_ENABLED` during that build. Neither it nor the
server-side test above qualifies a newer embedded Flutter candidate.

The optional Identity workflow **Identity in TestLab web** is a separate
qualification on a standard public GitHub-hosted runner with read-only
contents, no hosted secrets and blocked runner link-local egress. It checks
out that exact TestLab source without editing TestLab or AppForge. The existing
[Identity Flutter CI](../../.github/workflows/identity-validation.yml) pins the
runner toolchain; the TestLab
[platform workflow](https://github.com/Anselm04/TrillionAI-TestLab/blob/9ebf3f01949926a23ebe6a69f3129ff8324349cb/.github/workflows/platform-builds.yml)
is the source reference for disposable scaffold-and-copy qualification.

The run constructs a scratch app and verifies that the resolver uses the
nominated Identity checkout, not TestLab's committed pin. It logs both source
revisions, the dependency lockfile digest, and the compile output digest. It
runs analysis/widgets and compiles web with Identity explicitly enabled and
synthetic settings. There is no artifact publication or live Auth access.
A passing run proves this exact source pair builds on the stated qualification
toolchain. It does not establish parity with TestLab's older Flutter CI pin,
real login or email delivery, signed Android/iOS callbacks, or deployment
readiness. Those remain separate acceptance items.

## Handoff preflight after protected storage (#140)

The last enabled web result ([run 47206797987](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/47206797987))
used Identity `97cb1318a73544509d08d7a5c3544cf1507e6e5c`, before the
protected-storage change. Do not reuse it as a pass for a newer revision.

1. **Toolchain and resolved lock.** TestLab's existing platform CI uses
   Flutter 3.29.3 (Dart 3.7.2). The current Identity SDK requires
   [shared_preferences 2.5.5 or later in the 2.x series](https://pub.dev/api/packages/shared_preferences/versions/2.5.5)
   for legacy-store cleanup. That version needs Flutter 3.35 and Dart 3.9,
   which the package now declares as necessary lower bounds, not a tested
   compatibility promise. The Identity reference lock needs Flutter 3.47
   and Dart 3.13 or newer. Identity CI tests the locked resolution on
   Flutter 3.50.1 and Dart 3.14.0. A consumer resolves its own lock; changing
   TestLab's Identity SHA alone on 3.29.3 cannot satisfy the direct dependency.
   Reuse the read-only workflow for the named candidate. Record both revision
   SHAs, toolchain, resolved lock digest and exact Supabase Flutter version.
2. **Host initialization.** At TestLab revision above,
   [the host manifest](https://github.com/Anselm04/TrillionAI-TestLab/blob/9ebf3f01949926a23ebe6a69f3129ff8324349cb/frontend/pubspec.yaml)
   pins Supabase Flutter 2.15.4 and [startup](https://github.com/Anselm04/TrillionAI-TestLab/blob/9ebf3f01949926a23ebe6a69f3129ff8324349cb/frontend/lib/main.dart#L28)
   constructs Supabase with PKCE but default storage. An SDK pin update does
   not configure native protected storage. Verify the signed host initializes
   Supabase with `identityFlutterAuthOptions` or an equivalent for both
   session and verifier storage. The adapter's offline evidence used
   Supabase Flutter 2.18.3; qualify the actual resolved version.
3. **Native acceptance.** Confirm Android package/signing fingerprint, iOS
   team/bundle identifiers and associated-domain entitlements against the
   hosted association files. Exercise exact verification and recovery links
   from a cold and warm start, plus protected-storage upgrade, locked-device
   behavior, backup exclusions and logout. See [storage qualification](native-credential-storage.md)
   and the [acceptance runbook](../RUN_AND_ACCEPTANCE.md).

This preflight does not change TestLab or establish an enabled build,
protected host storage, or signed-device acceptance for the newer revision.

## TestLab integration handover

Identity [PR #254](https://github.com/Anselm04/TrillionAI-Identity/pull/254) is
open at `ba5e627475acf366a093451b25a3a2fbed79205d`. The enabled consumer build
[run 47506071000](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/47506071000)
reached Dart package resolution. TestLab's `frontend/pubspec.yaml` fixes
`supabase_flutter` at `2.15.4` while Identity requires `^2.18.3`. Those
constraints cannot resolve together. The failure is the recorded starting point
for TestLab's integration phase.

After approval in the TestLab phase, pin a compatible TestLab toolchain and
Supabase Flutter resolution, verify protected PKCE storage, and rerun the
enabled web build against the exact Identity candidate. Retain both source
SHAs, the resolved lock digest, build output and test outcomes. Then exercise
the browser, backend and signed-device scenarios in the
[qualification backlog](testlab-qualification-backlog.json).

The RC2 source tag adds opt-in Identity capabilities and retains the same
dependency requirement. The enabled TestLab build remains pending against
RC2 after a separately authorized compatible consumer resolution. The
[RC2 checkpoint](rc2-engineering-checkpoint.json) pins the exact source and
the historical and current engineering evidence available to TestLab.

### Exact build inputs

The enabled TestLab web qualification now materializes both package trees
from the verified Git commits into disposable scratch directories. Every
ordinary Git blob is checked against its object ID before use. Untracked
files and changes found only in a working tree never reach the build.
Unsupported link or submodule entries fail the qualification rather than
being followed. The generated app resolves the scratch Identity package
and still verifies that it has not silently selected the consumer's old
pin. Both original repositories remain untouched.

This follows the explicit input-key and provenance distinction in the
[upstream setup-node cache implementation](https://github.com/actions/setup-node/blob/49933ea5288caeca8642d1e84afbd3f7d6820020/src/cache-restore.ts)
(MIT, blob `af12ad83c205c6a94ec01c302e2e4e7b4fd08280`), without copying
upstream code or relying on a cache. Local fixture tests demonstrate exact
bytes, exclusion of dirty and untracked input, and safe refusal of a link.
The full enabled Flutter build still runs only on the restricted standard
public runner.


Compatibility repair: TestLab PR #124 supplies the updated consumer manifest, toolchain and protected storage. The enabled qualification is pinned to that exact candidate, not a silently overridden dependency. Merge of this Identity PR requires the enabled build to pass.
