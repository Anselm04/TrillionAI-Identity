# Optional web signup waitlist form (ID 10)

`VITE_IDENTITY_SIGNUP_WAITLIST` is false by default. When approved and
configured, the web signup screen shows a separate form for requesting
invite review. It requires explicit contact intent and sends one exact
email address, without a session or credentials. Opening the form or changing a field does not submit it.
A timed-out submission is never retried automatically.

The reply is neutral. It does not expose records, account status,
admission or provider data. A backend acknowledgement clears form input
and consent state; an uncertain timeout never retries. Navigating away or
changing the authentication screen invalidates a late response. The
backend and database remain authoritative for their independent gates;
the form itself does not send mail or create accounts.

Reference-first: GitHub’s MIT Primer React FormControl revision
`f71dce4869dedf4cb8460ed2fa8e18edc0604198`, blob
`2b4b597e865841b7ef61ec3a57830310638c529f`, uses visible labels for input,
associated descriptions and validation state. The Identity form uses
native fields and a status region without copying source or adding a
dependency. Local tests cover exact purpose, normalized addresses and
neutral outcome handling. The loopback mounted browser fixture exercises
explicit consent, single submission, clearing data and late-response discard.
Installed operator and signup environments
remain separate from this source work.
