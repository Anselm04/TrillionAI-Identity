# Password storage: disposable Supabase Auth evidence

Supabase Auth is the existing password authority; Identity does not introduce
its own password database or a second hashing layer. Reviewed pinned Supabase
Auth commit `de07a71a7245e11076c5cc385afd6cd55b71ef76` (MIT, commercial evidence
in [AGENTS.md](../../AGENTS.md)). `internal/crypto/password.go` (blob
`952ee8a2d23a2199d3aea147e083ba7aff032bf8`) generates the bcrypt verifier;
`internal/models/user.go` (blob `661c206670d4d62f3092c513282b695faa7a1926`)
assigns that verifier, rather than the password, to the provider record.
No upstream code was copied and no runtime settings were changed.

Run [the disposable loopback fixture](../../scripts/qualify-email-change-loopback.sh)
with `--include-password-storage` and reviewed local PostgreSQL, GoTrue and Mailpit
binaries plus `PSQL_BIN`. The fixture uses the Identity signup adapter and a
real local Auth instance. It confirms two synthetic accounts that receive the
same fresh password, checks matching and nonmatching logins, and verifies in the
disposable database that their stored values are bcrypt verifiers with
different salts. The database returns only a boolean to the harness. No
plaintext password, verifier, code, or key is printed. The fixture also reruns the
existing two-address email-change qualification.

This does not attest to a hosted provider's configuration, production password
policy, leaked-password detection, or the handling of real customer accounts.
