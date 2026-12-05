# Optional Flutter signup waitlist (ID 10)

`--dart-define=IDENTITY_SIGNUP_WAITLIST=true` enables the optional signup
form for a configured host; the flag defaults off. The independent
Identity API and database flags are still required. This is a contact
request only, not an account, invitation or signup approval.

Only the normalized email address and explicit consent are submitted on
the allowlisted public endpoint. The native API does not attach an
authorization token, does not follow redirects, uses the same total
request deadline as public email sign-in, and makes one attempt. Only
the fixed HTTP 202 acknowledgement is accepted; no provider message is
shown. A result that arrives after leaving the form cannot change
the next screen.

Reference-first: mirrors the existing [web waitlist form](signup-waitlist-web.md)
and Flutter public request transport without adding a provider or a
parallel signup authority. The reusable widget is exported for host
composition, with submission delegated to the host's scoped Identity API.

The standard Flutter CI job covers widget tests with synthetic contacts
and responses. Signed-device, hosted policy, and actual contact handling
remain separately unqualified. No activation or deployment is included.
