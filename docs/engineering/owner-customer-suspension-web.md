# Optional customer suspension console

`VITE_IDENTITY_OWNER_CUSTOMER_SUSPENSION=false` hides the reference web
panel unless explicitly enabled. The backend's separate flag and
authorization are still required. The panel is available only to the
current verified owner profile and MFA session. The API independently
requires fresh TOTP for both status and state changes.

The console uses one exact customer ID. It does not list accounts,
autofill a customer, or perform a change on inspection. After review,
a distinct confirmation specifies the exact target. Restoration is
bound to the exact hold generation just inspected. Provider restrictions
or conflicts offer no action; unconfirmed results clear the selection
and ask the owner to inspect again instead of retrying. Session changes
discard stale results. The form never changes billing or deletes data.

Reference-first: reuses the existing audited owner lookup view and
the separate confirmation/cancellation already qualified in the owner
waitlist console. The provider-backed operation and pinned Supabase
references are in [the backend qualification](owner-customer-suspension.md).
No new provider or authorization path was added.

Verified by web typecheck/build, 109 web tests, and a mounted loopback
Chromium fixture with synthetic API responses. Hosted owner use,
customer-facing self-service, and other products remain separate.
