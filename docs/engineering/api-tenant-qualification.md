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

## Bounded organisation discovery

Reinspected Appwrite's team membership listing
[`Memberships/XList.php`](https://github.com/Anselm04/Appwrite-Source-Code-Reference/blob/9aa1f4aef4ad25b0f9d49fd9b309f037bfcab22d/src/Appwrite/Platform/Modules/Teams/Http/Memberships/XList.php)
(BSD-3-Clause, blob `18b3698ebf7fbb67644ad42a1ba5b010362ec2b7`; licensed
commercial reference recorded in AGENTS.md). It uses a server-selected
tenant filter and rejects invalid cursors; Identity preserves its own
caller-derived membership filter and does not copy PHP.

All active membership pages and metadata batches share one deadline.
Every batch must return the exact selected organisation IDs, with
valid roles and metadata. Missing, duplicated, unrelated or malformed
metadata returns unavailable rather than a partial directory. An
authoritative empty membership lookup remains a valid empty list.
Organisation names keep PostgreSQL's character-count semantics.

Offline HTTP verifies those cases and the shared signal. The disposable
Auth/PostgREST/PostgreSQL tenant qualification still passed scoped
discovery, roster, invitation and removal. This is not a transactional
directory snapshot across separate pages, and not installed product
acceptance.

## One-snapshot organisation detail

Reinspected Appwrite's scoped
[`Teams/Get.php`](https://github.com/Anselm04/Appwrite-Source-Code-Reference/blob/9aa1f4aef4ad25b0f9d49fd9b309f037bfcab22d/src/Appwrite/Platform/Modules/Teams/Http/Teams/Get.php)
(BSD-3-Clause, blob `52a66edf56d2750bf17fceedc00fe82ba258cee5`;
commercial reference in AGENTS.md). Identity keeps its own existing
tenant roles, uses its roster RPC's scoped read principle, and copies
no PHP or provider authority.

The detail endpoint now reads active caller membership, the exact
unexpired session and the organisation together in one SQL snapshot.
The function is service-role-only; it returns just organisation ID,
name and the caller's tenant role. Absent access is indistinguishable
from absent detail. A failed or mismatched projection is unavailable,
not an accidental response from a different tenant. The existing
API guard remains in force.

Disposable PostgreSQL verifies the function's role grants, successful
customer reads, foreign/suspended memberships, expired/revoked
sessions and membership removal. The disposable API fixture
also verifies existing tenant detail, roster, invitations and removal
on actual Auth/PostgREST. No shared database was migrated and no
installed client acceptance was claimed.

## Private roster and invitation response contracts

The reference Appwrite membership list (exact source above) constructs
a bounded membership result after tenant filtering rather than returning
unchecked provider data. Identity independently validates the existing
SQL projections at its HTTP boundary: at most 100 known member or
invitation records, exact fields, strictly advancing IDs, and a cursor
that matches the last entry of a full page. Both reads have a
four-second database deadline. True empty and denied results remain
distinct from malformed or unavailable responses.

The SQL read permissions and cursor scheme are unchanged. If an
unexpected store response contains an invitation secret or another
unrecognized field, the API refuses the whole response before sending
any rows. Unit and offline HTTP cover the boundary, and disposable
Auth/PostgREST/PostgreSQL still passed the actual roster and invitation
journey. No hosted API or installed product was changed.

### Session-bound private tenant pages

Building on the existing role-scoped roster and invitation queries and the
Appwrite caller-filter pattern above, the service-only dispatch checks the
exact unexpired caller session in the same SQL statement as the existing
page read. The existing tenant role rules, page bounds, ordering and response
projection stay in force. A revoked, cross-account or expired session gets
the same denial as an unauthorized role. No prior session is recovered or
softened, and no new raw provider records are exposed.

Targeted disposable PostgreSQL verified service-only grants, staff roster,
owner invitation access, customer/staff role refusals, cross-account,
expired and revoked sessions. Disposable Auth/PostgREST still exercised
the real tenant routes with membership removal and required audit. The
new migration has not been applied to a shared database.
