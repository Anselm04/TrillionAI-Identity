# Browser “Keep me signed in” (ID-028)

Before starting sign-in, the reference web app lets the user keep the
existing shared-browser behavior (the unchanged default) or choose tab
storage. It does not transfer an active session or start a second
Supabase client. The choice stores only an opaque tab namespace;
Supabase stores and rotates its own credentials. The selection reloads
the signed-out app so one storage policy applies from the start of a
sign-in or callback.

Shared sessions keep the exact original project storage and browser
synchronization key. Tab sessions use session storage and a separately
generated project-and-tab namespace for the SDK state and its broadcast
channel. Ordinary newly opened tabs do not adopt that session. Browser
session restore or tab duplication can copy storage; this is not a
hard browser-close expiry or revocation guarantee. Signing out ends
the selected session. When the selection store is blocked or corrupt,
the app uses nonpersistent in-memory storage rather than silently
promoting a previous tab choice to persistence. It does not offer email
links in that mode, since the verifier would be lost on navigation.
Request a new link
after changing the setting.

## Evidence and reference

The locked Auth JS 2.117.1 `GoTrueClient.ts` artifact SHA-256
`7552500e375665e28acf23fb552ccbf1ef11379afab15859b2f670f1ae9aee9f`
selects the supplied storage when session persistence is enabled and
names its browser BroadcastChannel with the selected storage key.
The implementation uses those supported SDK options without copying
upstream code. [SDK storage behavior](https://supabase.com/docs/reference/javascript/auth)
and [commercial reference](https://supabase.com/customers/shotgun).
No token algorithm, MFA requirement, entitlement, or provider policy
changed.

The [mounted email-link fixture](email-sign-in-link-qualification.md)
uses the real disposable provider and Identity API. It checks the
default, selects tab storage before sign-in, redeems the link in that
same browser tab, confirms that an independent tab is still signed
out, and confirms same-tab reload and sign-out across reload. Unit
tests check namespace isolation and fail-closed storage. This is not
a signed-device, hosted browser-provider, or operating system session
restore certification.

## Shared tab session synchronization (ID-050)

Reviewed the same locked Auth JS `GoTrueClient.ts` described above.
The client opens its BroadcastChannel on the configured storage key
and delivers same-project session events to subscribers. Identity's
existing observer ignores late initial snapshots and clears account-
scoped views and pending work on sign-out. This check does not add a
browser credential cache, broadcast channel, or another authority.

The mounted command below ran in isolated Chromium against the real
disposable Identity API and Supabase Auth, with synthetic accounts and
a temporary trusted HTTPS certificate. Two already-open default-mode
tabs showed the same verified account after signing in on one. Signing
out there removed the private account controls from the other without
a navigation or reload. A third tab in the **same browser context** used
tab storage and retained a different verified account through both
events and its own subsequent reload. The private sign-in did not
appear in the already-open shared tab. Existing link and numeric
sign-in paths and mounted signup, preferences, and history were
rerun in the same command.

```sh
bash scripts/qualify-email-change-loopback.sh --include-mounted-magic-link
```

This is not hosted, multi-browser, native or cross-device qualification;
it does not change any product, browser-host or provider settings.
