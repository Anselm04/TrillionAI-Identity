# Offline account-migration preflight (ID 108)

The local preflight checks one proposed migration batch against two
independently prepared inventories. It never connects to an account
provider, applies changes, checks the provenance of supplied inventories,
or authorizes a migration.

Inputs are JSON:

- Source inventory: `source` and `account_refs` (operator-created
  SHA-256 account references, not email addresses or credentials).
- Target inventory: `target` and `eligible_identity_ids` (existing
  Identity account IDs from an independently checked inventory).
- Proposal: `source`, `target`, exact file digests
  `source_inventory_sha256` and `target_inventory_sha256`, and
  `accounts` with only `source_ref` and `identity_id` on each row.

Supply the expected source and target explicitly:
`npm run check-account-migration -- SOURCE TARGET source.json target.json mapping.json`
from `backend`. A proposal must cover the entire supplied source inventory
one-to-one within the 5,000-account batch bound. Unknown target accounts,
duplicated identities, incomplete rows or changed inventory bytes fail.
Only the account count and proposal digest are printed. Input files are
not an approved storage location for secrets, even for rejected rows.

Synthetic unit and CLI tests cover valid and incomplete mappings,
scope/digest mismatch, duplication, and rejection without echoing private
values. Operator authorization, provenance checks, provider-side transfer
or creation, user confirmation, and installed acceptance remain separate.

## Authorized bulk migration via verified signup

A migration operator can admit a bounded batch through the existing provider
signup path, without importing verifiers or setting an account as verified.
Use `backend/scripts/import-migration-signup-evidence.ts` with Node's
existing `tsx` loader. The default mode must be selected explicitly with
`--verify TRUST PACKET SIGNATURE`; it is offline. The trust file supplies
the approved `source`, canonical target `issuer` ending in `/auth/v1`, and
Ed25519 `publicKeyPem`. The packet needs version 1, kind
`migration-signup-admissions`, the same source and issuer, a UUID
`batchId`, UTC `issuedAt` and `expiresAt`, and 1 to 1000 unique approved
`emails`. The signature is the 64-byte Ed25519 signature over the exact
packet bytes. No passwords, verifiers or legacy authentication tokens are
accepted.

Only the independently authorized operator may use the explicit `--apply`
mode with the certificate-verified `IDENTITY_PRODUCT_EVIDENCE_DATABASE_URL`
and the exact target `IDENTITY_PRODUCT_EVIDENCE_ISSUER`. The account
admission policy must already be enabled. A batch adds only the existing
private signup admissions atomically. It cannot overwrite an unrelated
admission or create a tenant role. The normal signup flow still verifies
domains, eligibility and the customer's mailbox. The product separately
authorizes migration of its assets, user bindings and prior service
entitlements. No external data transfer was performed during engineering.

Reviewed the pinned MIT Supabase Auth `internal/api/admin.go` blob
`b141ebee71ac438c46e4f8847f311701e497a13f` and `internal/api/signup.go`
blob `7399723da1b9dc64397089d81a1bcb3d6bb7a12c`. The migration reuses the
normal signup and operator evidence boundaries rather than the privileged
direct account creation route. The commercial reference and license are
recorded in AGENTS.md.
