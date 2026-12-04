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
