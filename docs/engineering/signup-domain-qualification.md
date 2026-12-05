# Signup domain policy qualification (requirements 20 and 24)

On 3 December 2026, exercised the existing signup-domain migration
(blob `1fef99022039fc2debdf86680e6da709f8d4b318`) against the actual signup route, starting
from Identity `2b765e41f8e14f0b3b219ceb307c75da32051807`. The optional replay applies the
unchanged migration to a disposable PostgreSQL `16.16` database and enables
the existing hook only on a loopback instance of unmodified Supabase Auth
`de07a71a7245e11076c5cc385afd6cd55b71ef76` (MIT). The commercial
reference and exact owner Supabase before-user-created example
(`ea5657f60e386ba8f73d25e4690c305c6de6a4d0`, Apache-2.0) are
documented in [the runbook](../RUN_AND_ACCEPTANCE.md). Inspected the
provider signup handler (`internal/api/signup.go`, blob
`7399723da1b9dc64397089d81a1bcb3d6bb7a12c`), config (`internal/conf/configuration.go`,
blob `b03468c98456022fdfa0127b476b1051377cce9b`), and hook executor
(`internal/hooks/hookspgfunc/hookspgfunc.go`, blob
`ce8ee2a32e7c0b74e29d770f363deecc3360bc5f`). Runtime and policy code
were not changed.

The local provider denied signup from the exact configured deny domain and
from an unlisted domain, returning no account or session and generating no
captured mail. The exact allowed domain registered without an active
session, received local confirmation mail, and completed the HTTPS
callback for the same account. No real domains or addresses were used.

Run `bash scripts/qualify-email-change-loopback.sh --include-signup-domains`
with the [pinned local setup](email-change-qualification.md). The local
Auth connection owns its disposable test database; least-privilege grant
coverage comes from the existing SQL test, not from this replay. This
does not install policy on a hosted provider, supply a maintained
disposable-domain feed, or qualify hosted rollout, different signup modes,
or signed devices. Existing accounts and email changes are not asserted to
be governed by this new-user hook.

## Offline preflight for an operator-maintained denylist

An operator can validate a separately reviewed local denylist snapshot
against its approved SHA-256 digest. Use one exact lowercase ASCII DNS
name per LF-terminated line, sorted bytewise with no duplicate, comment,
wildcard, URL, mailbox, or trailing dot. Names such as IDNs are recorded
in ASCII DNS form. A subdomain is not implicitly covered by its parent.
The preflight reads a bounded local file and returns only the count and
digest. It does not download or supply a list, probe domains, configure
an allowlist, apply rows, change existing Identity policy, or send data.

```sh
cd backend
node --import tsx scripts/check-signup-denylist.ts APPROVED_SHA256 approved-denylist.txt
```

Maintaining the real list, choosing its contents, and applying an approved
provider change remain operating decisions. The local check does not
establish that a domain is disposable. The validator follows the existing
Identity SQL and reviewed Supabase before-user-created reference above;
Supabase Auth `de07a71a7245e11076c5cc385afd6cd55b71ef76`,
`internal/api/signup.go` still owns provider signup and hook invocation.
No upstream code was copied and no dependency was added.
