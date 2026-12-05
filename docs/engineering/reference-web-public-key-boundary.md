# Reference web key separation (ID 128)

The Identity reference web app checks the resolved
`VITE_SUPABASE_PUBLISHABLE_KEY` before a Vite build or development server
starts. Known Supabase server-only key formats are rejected without placing
the key in the error. Supabase publishable and legacy anonymous keys still
use the existing client and policies. Inspecting a legacy role here is
classification for a build guard, not validation of a JWT or authorization.
Other host builds, Flutter, project matching, live secret provenance and
credential rotation are outside this guard.

References: the MIT Supabase Auth revision
`de07a71a7245e11076c5cc385afd6cd55b71ef76` defaults to privileged roles
`service_role` and `supabase_admin` in `internal/conf/configuration.go`
(blob `b03468c98456022fdfa0127b476b1051377cce9b`). The
[Supabase API key guide](https://supabase.com/docs/guides/getting-started/api-keys)
documents the newer server-only key format. Pinned Vite 6.4.6's installed
`dist/node/chunks/dep-Cohbwjf9.js` resolves env inputs before invoking
`configResolved`. No source was copied.

Tests exercise actual Vite build rejection and dev config rejection for
synthetic privileged keys, without including values in diagnostics. They also
verify accepted public key types in the same resolved configuration.
