# Identity API tenant and invitation qualification (112, 113, 116)

Baseline: `0e364d318e638eb8d3cf8c8de6670f9e4f18a929`.
Reference inspection: Appwrite Teams HTTP at reference
`9aa1f4aef4ad25b0f9d49fd9b309f037bfcab22d`, BSD-3-Clause license
blob `8dcd0631cf592479fc40d7bec6203e84b2a31a9f`. Inspected the
tenant-bound roster query and atomic organisation and membership actions:
`Memberships/XList.php` (`18b3698ebf7fbb67644ad42a1ba5b010362ec2b7`),
`Teams/Create.php` (`ed4a830bd13c6128514a1918eed9c65d0fa147a9`), and
`Memberships/Update.php` and `Memberships/Delete.php`
(`1c2d0998c4a2d2c0544027283e07eeb7d94b5932`,
`e9734dbe9430adaf3a40f54e6d2909e31939720f`).
[Commercial support evidence](https://appwrite.io/blog/post/customer-story-creators-mind).
No Appwrite implementation was copied.

The built Identity API is exercised over the
[disposable Auth, PostgREST and PostgreSQL stack](api-session-inventory-qualification.md),
using real local provider email confirmation and three synthetic accounts.
The fixture checks two separate organisations, anonymous and unrelated tenant
denial, invitation metadata without tokens or digests, single-use acceptance
for the verified invited account, assigned staff membership, denied invite
listing for staff, explicit pending revocation, last-owner protection,
withdrawal of access after membership removal, and exactly the corresponding
successful transition audit events.

Run `bash scripts/qualify-email-change-loopback.sh --include-api-tenant`
with the pinned session-inventory setup. This is evidence for these Identity
API and database paths, not qualification of hosted delivery, product tenancy
or production settings. No provider, product integration or migration was
modified.
