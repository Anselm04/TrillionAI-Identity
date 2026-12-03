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

## New-password boundary

The same pinned provider's `internal/api/password.go` (blob
`8939915932cd32a7c1fbe3af36e036357b8b81f4`) checks the byte length before hashing.
The published limit is 72 UTF-8 bytes, not 72 characters. Disposable signup
accepted exactly 72 bytes and rejected 73 bytes with both ASCII and multibyte
inputs. Identity's new-password API and web/Flutter forms match that boundary
without trimming or truncating passwords. Existing minimum-length, sign-in and
current-password proof behavior is unchanged. The headless provider paths remain
subject to the provider's own validation. No changes to the provider algorithm,
configuration, or user data.
