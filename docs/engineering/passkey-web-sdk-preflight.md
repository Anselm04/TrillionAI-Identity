# Web passkey SDK compatibility (ID-007)

This change pins a passkey-capable SDK for the Identity web app. It does
not enable passkeys, expose passkey prompts, change backend privileges,
create another Supabase client, or change any product's host or provider
configuration. Identity's existing PKCE, project-scoped session storage,
verified-contact policy, and fresh TOTP guard remain unchanged.

## Reference and precise scope

- The old `@supabase/supabase-js` pin (2.57.0) used Auth JS 2.71.1,
  whose installed source does not expose the primary passkey methods.
  Supabase's [passkey guide](https://supabase.com/docs/guides/auth/passkeys)
  describes the SDK and relying-party prerequisites.
- The reviewed [published Auth JS 2.117.1 artifact](https://registry.npmjs.org/@supabase/auth-js/-/auth-js-2.117.1.tgz)
  has SHA-512 integrity
  `sha512-3vJpc5thxaovbZ2zrWagzp/ZtCcXpQk1xftinzneNB1XLdhAmjqChOnj2Y8wpriYEFVvlqC+sFbR0JBUi83hDA==`.
  Its MIT license has SHA-256
  `334dd6820e2eaeab2064e7c59001b810566728a28a41a7c1dbf69bbee17d0936`.
  `src/GoTrueClient.ts` has SHA-256
  `7552500e375665e28acf23fb552ccbf1ef11379afab15859b2f670f1ae9aee9f`.
  It delegates the browser ceremony to WebAuthn and persists a successful
  provider sign-in through the existing session handler. No reference code
  was copied. [Documented commercial use](https://supabase.com/customers/shotgun).
- The web lockfile follows the upstream package's aligned dependency
  versions. Its Storage client resolves to 2.117.1 rather than 2.119.2;
  Identity web does not use Supabase Storage, Functions or Realtime
  surfaces. The upgrade is scoped to the web package. The dependency's
  Node 22 minimum is met by the existing 22.23.5 CI pin.

## Executed compatibility checks

Compared to Identity base `05af3df243486a5d24b709beec75ebd7cf6f78b6`
with Node 22.23.5 and npm 10.9.9:

- Web clean install, type check, 73 offline tests, and Vite production build passed.
  Tests include the pinned client broadcasting sign-in and sign-out across
  the project's browser sessions. The entry chunk grew from 117.33 kB to
  137.68 kB gzip; the existing large-chunk warning is present on both builds.
- The npm registry advisory check reported no advisories in the installed
  production dependency graph on 2026-12-04. This is not an independent
  security review.
- With the SDK candidate, the existing disposable HTTPS provider fixture
  passed both email-change confirmation orders, backup TOTP, password
  recovery, and session-scoped sign-out. No live email, account, provider
  configuration, device, or product was used.

Next qualify actual registration and sign-in on an explicitly configured
test relying party, including authenticated enrollment and preservation
of the existing authorization rules. A newer SDK and the checks above
do not certify that ceremony or a hosted or signed-device flow.
