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
