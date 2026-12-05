# Reference web key separation (ID 128)

The Identity reference web app checks the resolved
`VITE_SUPABASE_PUBLISHABLE_KEY` before a Vite build or development server
starts. Known Supabase server-only key formats are rejected without placing
the key in the error. Builds with a configured value now also reject unknown
formats: only the documented publishable prefix or legacy anonymous role is
accepted. No configured key in an offline build still works for compilation,
not for authentication. Development preserves synthetic fixture inputs.
Inspecting a legacy role here is
classification for a build guard, not validation of a JWT or authorization.
Other host builds, Flutter, project matching, live secret provenance and
credential rotation are outside this guard.

References: the MIT Supabase Auth revision
`de07a71a7245e11076c5cc385afd6cd55b71ef76` defaults to privileged roles
`service_role` and `supabase_admin` in `internal/conf/configuration.go`
(blob `b03468c98456022fdfa0127b476b1051377cce9b`). The
[Supabase API key guide](https://supabase.com/docs/guides/getting-started/api-keys)
documents the newer server-only key format. Pinned Vite 6.4.6's installed
`dist/node/chunks/dep-Cohbwjf9.js` (installed blob
`b776dcea8ec7aa21987072fd1eea75bef9b1d35a`) resolves env inputs before invoking
`configResolved`. No source was copied.

Tests exercise actual Vite build rejection and dev config rejection for
synthetic privileged keys, without including values in diagnostics. They also
verify accepted public key types in the same resolved configuration.

Reproduced the previous build configuration accepting a synthetic marker
with no public credential format. Vite tests now refuse such values before
build without echoing them. The shape is not a credential authenticity or
project binding check.
