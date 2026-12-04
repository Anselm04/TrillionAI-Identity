# Browser tab session synchronization (ID-050)

The web reference uses the existing auth-js browser session events. Its
Supabase client keeps browser sessions enabled; it does not introduce a second
token store, synchronization protocol or independently authenticated tab.
The application listens to those events and invalidates any previous
account-operation context when an account signs in or out.

Inspected exact lock-pinned Supabase JS 2.57.0 `src/SupabaseClient.ts`
(SHA-256 `163ed9a8377ec09a96d747c63a1473310dd0c8612e4fface2cf5aac00816b359`)
for the default project ref storage key and exact Auth JS 2.71.1
`src/GoTrueClient.ts`
(SHA-256 `facb89baaca4a4f37bc2618a18b08d0ca5bfbc295aaf87879a33cd3406f0e657`;
MIT license SHA-256
`334dd6820e2eaeab2064e7c59001b810566728a28a41a7c1dbf69bbee17d0936`).
Provider commercial evidence remains in AGENTS.md. When browser
`BroadcastChannel` and persistence are available, the provided auth client
broadcasts sign-in and sign-out to clients with the same storage key.
No provider code was copied.

The new offline fixture runs two instances of that exact SDK against the
same synthetic project and holds an independent project as a control.
It uses an in-process browser storage double, Node's BroadcastChannel and a
stub for the two provider responses. It passed locally with the CI-pinned
Node 22.23.5. It verifies the browser-facing SDK contract, not two actual
browser windows, browser storage restrictions, shared custom domains or hosted
cross-product behavior. No real tokens, accounts or provider traffic.

## Custom provider configuration and storage boundary

The pinned Supabase SDK accepts a custom storage key. Its default key uses
only the first host label. Standard hosted `https://<project>.supabase.co`
keeps the same key and existing session behavior. For a configured custom
origin, port or gateway path, Identity instead derives the key from the full
normalized provider URL. It does not import a session stored under the old
ambiguous custom-provider key. Custom-provider users will sign in again
after this change is released; any existing web deployment needs its usual
review before upgrading. This does not change provider-issued tokens or
remove sessions from a server.

The browser startup also rejects ambiguous, credential-bearing and
non-HTTPS configured URLs. Only loopback HTTP in Vite development is
allowed for local tests. The same normalization feeds both the storage
namespace and the provider constructor. No new dependency or hosted URL
was configured. Local configuration tests and the pinned SDK tab fixture
check isolated namespaces and preserve synchronization for the same project.

Local validation on Node 22.23.5: the web type check, all 54 web tests and
the production bundle build passed. The build's existing chunk-size warning
does not affect session or provider qualification.

## Order startup behind newer auth events

The reference app uses a single provider event stream to resolve startup.
It no longer performs a standalone startup read that can finish after a
newer sign-in, sign-out or recovery event. Only the first accepted event can
be an initial snapshot, so a delayed snapshot cannot replace newer state.
Existing verified-session checks and account context invalidation are
unchanged. The provider remains the authority for the current session.

This follows the inspected Auth JS 2.71.1 `onAuthStateChange` and
`_emitInitialSession` implementation above. The provider emits an initial
event for a new subscriber, including a null session on its initial-error
path. The reference app applies it synchronously and unsubscribes on teardown.
No provider code was copied. Two out-of-order event assertions failed in the ungated observer fixture
and passed with the guard. All 58 web tests, the web type check and the
production bundle build passed on Node 22.23.5. Actual
browser/product error and recovery behavior remains separate qualification.
