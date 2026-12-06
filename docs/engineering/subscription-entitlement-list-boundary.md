# Subscription entitlement listing boundary (135)

[Stripe's pinned List subscriptions contract](https://docs.stripe.com/api/subscriptions/list?api-version=2025-02-24.acacia)
returns a page with a continuation flag and supports a cursor based on
the last subscription ID. Identity checks every page against the
authenticated account's existing customer mapping, requires a complete
item list and unique subscription IDs, and refuses malformed or repeated
results instead of returning a partial list. Stripe page reads share one
15-second request/body deadline after the caller-scoped mapping lookup.
That lookup has a separate four-second deadline and a fixed projection.
Only a successful no-row response represents an unmapped account; an
unavailable or malformed mapping never contacts Stripe.

The loopback Identity HTTP fixture verifies an unconfigured billing
hook fails closed. A configured synthetic hook returns only current
active access and cancellation grace that has not expired. Past-due,
expired, missing-cutoff, and invalid-cutoff rows grant nothing. When the
Stripe adapter's disposable transport returns a duplicate on a later
page, the account API returns an error and no grants. No live Stripe
call, checkout, cancellation, entitlement provisioning, or pricing
change was made. Installed product billing acceptance remains open.
