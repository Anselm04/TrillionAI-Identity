# Password sign-in provider failure boundary (ID 129)

The Identity HTTP password-login endpoint now gives the Supabase password
grant an eight-second deadline. It does not follow redirects or retry an
uncertain grant. A transport failure, deadline or provider outage returns
the generic `503 authentication_unavailable` response, not an incorrect
password error. Provider throttling remains distinct (429). A rejected or
unconfirmed credential remains a generic 401. The endpoint still requires
verified provider credentials and its existing audit write before returning
any tokens. A timeout does not establish that the remote provider performed
no work, and the caller does not receive unconfirmed tokens.

The same bounded fetch helper continues to serve the existing email-code
request. This change is limited to the Identity HTTP endpoint and its provider
connection; browser coverage is described separately below. It does not
change native SDK calls, MFA proof or hosted configuration.

Reference-first: checked MIT Supabase Auth revision
`de07a71a7245e11076c5cc385afd6cd55b71ef76`,
`internal/api/middleware.go` (blob
`ee9590ea32b7cadc9f93179f346736f43a90e388`) bounds provider handlers with
request context. Pinned Auth JS 2.71.1 from the backend lockfile uses its
injected fetch for the password grant and classifies transport failures
with `AuthRetryableFetchError`. Identity uses the existing SDK authority;
no provider code was copied.

The loopback HTTP contract fixture exercises bad credentials and unverified
email, provider throttling and outage, a thrown transport failure, and a
stalled provider grant. It verifies the actual abort signal, one upstream
call with redirect refusal, and the distinction between 401 and 503.
No real project or customer is used.

## Identity reference browser

The reference web client uses Supabase Auth directly, so it now bounds
the exact password POST to its configured Auth endpoint as well. The
client uses the same eight-second deadline, does not follow redirects,
and preserves caller cancellation. The configured host and gateway path
must both match. Refresh, OTP, unrelated traffic and the optional
Identity email-link transport keep their existing behavior. Embedded
hosts supply their own SDK client; the reference configuration does not
change them or Flutter.

The backend reference above was reviewed again. Pinned browser Auth JS
2.117.1's `GoTrueClient.ts` sends the password grant through the supplied
fetch and owns session processing. The new test calls the actual SDK on
a synthetic stalled transport, observes the abort and one attempt,
verifies no session is returned, and checks user-facing outage wording.
A separate contract test verifies exact URL/method scoping and abort
preservation.

## Suspicious-sign-in evidence (ID 77)

Identity currently throttles requests by source and bounds the shared login
bucket by source and email-derived digest. Its successful password sign-in
history and required login audit are not a failed-attempt detector or a
risk judgement. The deadline above fixes operational error classification,
not suspicious-sign-in detection. Dedicated detection and operator delivery
remain unverified; no new account lockout, detection threshold or alert was
introduced here.
