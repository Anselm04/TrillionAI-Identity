# ID-080 signed evidence feed boundary

Original TypeScript, no copied upstream code. Baseline RC2 evidence intake is
the existing identity_record_credential_breach RPC (migration 20261206120028).
Reference inspected: Supabase owner reference apps/docs/content/guides/auth/password-security.mdx,
blob 6d9b755fc0e8f224c0e4ff1158bced66e6830a69 (Apache-2.0; commercial evidence in AGENTS.md).
Its leaked-password checks are not a continuous account breach feed. Reuse
the existing Identity migration-signup-evidence Ed25519 trust pattern for
independently authorized signed account-correlated signals.

The verifier accepts strictly bounded packets and a separately configured
source and issuer trust anchor. The ingestion function requires an exact
true receipt from the independent database operator RPC. No application
role gains access, no passwords are accepted, no automatic account action
is added. The adapter is not a deployed poller or live provider integration.
A real source, correlation policy, operator scheduler and response policy
remain required. ID-080 remains partial until those boundaries are delivered.
Tests are included in backend Vitest; execution must be recorded from CI.

## Operator command

From backend, run `npm run import-breach-evidence -- --verify trust.json packet.json signature.bin` for offline verification. The independent operator can instead use `--apply` with IDENTITY_BREACH_ISSUER and IDENTITY_BREACH_DATABASE_URL configured for the authorized target. TLS certificate validation is mandatory. The database receipt must be exactly one row with recorded=true. No new database grants are created. A real provider and authorized account correlation remain activation prerequisites. Do not send raw credential material. The trust file must be controlled by the operator independently of incoming packets.

## Polling and batch execution

The operator may execute `npm run import-breach-evidence -- --poll trust.json` with the existing issuer and database variables and an operator-approved HTTPS IDENTITY_BREACH_FEED_URL. The endpoint must serve the signed batch envelope (version 1, entries containing standard base64 packet and signature). Redirects, non-JSON, non-200 and oversized responses are rejected. Timeout is 15 seconds for transport. Limit the operator network to the approved feed and database. The feed must retain/replay evidence long enough to recover missed polls; the database handles exact replay. A successful empty batch is not evidence that no accounts are compromised. Schedule this command externally under a dedicated independently authorized operator, with overlap prevented and failure alerting. No scheduler is installed or live source approved by this change.

## Recurring monitor

The independent operator can explicitly run `npm run import-breach-evidence -- --monitor trust.json` with the same approved settings and IDENTITY_BREACH_INTERVAL_SECONDS between 60 and 86400. Polls execute serially, with the interval measured after completion. Each attempt emits a sanitized success/failure status for the operator's supervised logging and alerting. SIGINT/SIGTERM stops future attempts. No process is installed by default. A supervisor must restart the monitor on database connection failure or process loss; run one instance per source. Approved feed, correlation and response policy remain outstanding.
