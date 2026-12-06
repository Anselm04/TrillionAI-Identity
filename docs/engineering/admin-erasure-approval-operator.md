# Administrative erasure approval operator (ID-105)

The operator imports a signed, exact-subject approval into the preparation ledger. It does not delete users, cancel subscriptions, release product holds or authorize an application runtime to access the ledger.

An independently controlled authority generates and protects an Ed25519 signing key. The owner must explicitly approve the public key and issuer after independently verifying custody. Configure the trusted operator environment with IDENTITY_ERASURE_ISSUER, IDENTITY_ERASURE_PUBLIC_KEY_SHA256 (SHA-256 of exact UTF-8 PEM), and IDENTITY_ERASURE_DATABASE_URL (independently controlled PostgreSQL connection, TLS certificate validation required). Do not give these operator credentials to the public API or product clients. No trust is enrolled by default.

The trust JSON contains issuer and publicKeyPem. Independently prepared expected-operation JSON contains operationId, subjectId, requesterId and cleanupPlanSha256. The signed raw UTF-8 JSON packet follows admin-erasure-approval.ts; the detached signature is exactly 64 binary bytes. Use the repository's TypeScript runner to invoke backend/scripts/import-admin-erasure-approval.ts with --verify, --apply, --prepare or --local-ready followed by trust, expected operation, packet and signature paths, in that order. Verification mode never opens a database connection. Apply requires matching operator environment and revalidates expiry immediately before recording. A duplicate operation or approval fails closed; inspect the ledger through the independently controlled operator rather than retrying with a new identifier.

After --apply records the independently signed approval, --prepare consumes it, establishes the local asset freeze and revokes sessions in one transaction. A failed freeze rolls back consumption. New provider sessions are refused while frozen. --local-ready checks the same exact operation, unexpired approval, current owner authority, absence of privileged subject roles, local product holds, billing mappings and sessions. It is read-only and does not release the freeze. A true result explicitly reports externalCleanupConfirmed:false and deleted:false. External product and billing freeze/cleanup guarantees and provider-supported deletion orchestration remain required before destructive execution; do not remove a mapping or freeze merely to obtain a positive readiness result.

## Offline product and billing receipt verification

`--verify-finality` accepts the same authority, expected operation, approval
packet and detached signature as `--verify`, followed by the independently
approved systems file and evidence bundle. The authority issuer and key
fingerprint must be pinned as for operator modes. Pin the SHA-256 of the approved
systems file with `IDENTITY_ERASURE_FINALITY_TRUST_SHA256`; never derive that
value from an unverified submission.

The signed approval binds the exact JSON bytes of the cleanup plan. That plan
names the operation, account and every approved product/billing system. The
bundle carries the plan as a JSON string and one signed receipt per system.
Each receipt binds the same operation, account and plan digest, attests cleanup,
and states how long the external freeze is held. A missing system, invalid or
duplicate proof, expired receipt, or freeze shorter than the approval window
fails verification. The output expires at the earliest proof deadline.

This mode performs no network or database access and never deletes or grants
permission. Receipt verification is intentionally separate from checking
Identity-local readiness and holds. A provider-backed final execution that
enforces the fence through deletion, approved signers, and actual external
fixtures are still prerequisites for any activation.

Reference commercial context: [Stripe 2025 annual letter](https://stripe.com/annual-updates/2025).
Reference reviewed: Stripe's MIT-licensed
[`src/Webhooks.ts`](https://github.com/stripe/stripe-node/blob/f4d501c787eeba28ce1646711147d6a2c891cddc/src/Webhooks.ts)
at `f4d501c787eeba28ce1646711147d6a2c891cddc` verifies authentic payload bytes and
limits signature age. Identity applies that boundary to independent Ed25519
signatures plus exact account, operation and freeze binding, reusing the existing
signed approval and bounded operator-file reader. No upstream source was copied.
Destination baseline: `28f9227692c8aeca34755c472d6ddf2547799a19`. Synthetic
coverage includes the operator entry point and requires no external credentials.

## Local fence while a provider outcome is unresolved

The operator-only execution reservation rechecks local readiness and stores
the digest and validity deadline of an already-verified evidence bundle with
one audit event. Preparation remains cancellable before reservation. Once
reserved, the same operation cannot be replayed or cancelled and the local
freeze stays in place. This reservation has no public runtime grants, is not
wired to a live operator mode, and cannot delete, unfreeze, or claim external
finality. A provider-backed finalizer and explicit reconciliation of uncertain
outcomes are required before enabling it.

Reference: [Supabase Auth `internal/api/admin.go`](https://github.com/supabase/auth/blob/de07a71a7245e11076c5cc385afd6cd55b71ef76/internal/api/admin.go#L594-L650),
commit `de07a71a7245e11076c5cc385afd6cd55b71ef76`, MIT license. Its provider-side
audit and mutation run in one transaction; the normal admin API has no
Identity-operation or external fence input. The original Identity migration
therefore serializes its own checks and state transition without wiring that
API as a substitute. Destination baseline `38430d8cecd83449f70bcb268d6ba4ec37d9c25b`;
the disposable PostgreSQL suite checks preservation, replay, expiry,
cancellation and denied runtime grants. No upstream code copied.
