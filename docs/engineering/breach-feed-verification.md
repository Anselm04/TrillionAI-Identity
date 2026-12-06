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
