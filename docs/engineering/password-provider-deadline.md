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
change host-supplied SDK clients or hosted configuration.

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
change them. The Flutter reference path has separate transport below.

The backend reference above was reviewed again. Pinned browser Auth JS
2.117.1's `GoTrueClient.ts` sends the password grant through the supplied
fetch and owns session processing. The new test calls the actual SDK on
a synthetic stalled transport, observes the abort and one attempt,
verifies no session is returned, and checks user-facing outage wording.
A separate contract test verifies exact URL/method scoping and abort
preservation.

## Identity reference Flutter app

The reference Flutter app supplies its pinned Supabase client with a
scoped HTTP transport. Only the exact configured password grant POST
is copied into an abortable, no-redirect request. Its eight-second
deadline covers response headers and body, preserving any caller abort.
The SDK, not this transport, still owns sign-in and session creation.
Other operations use their original requests. A timed-out attempt is
not automatically retried. Host-supplied clients are not changed.

Reviewed the lockfile-verified archives for Supabase Flutter 2.18.3
(client injection in `lib/src/supabase.dart`), Supabase 2.16.5 (custom
transport and ownership in `lib/src/supabase_client.dart`), GoTrue
2.27.3 (`lib/src/gotrue_client.dart`, `lib/src/fetch.dart`), and Dart
http 1.6.0 (`lib/src/request.dart`, `lib/src/io_client.dart`,
`lib/src/browser_client.dart`). No upstream code was copied.

The dedicated Flutter tests exercise the real SDK with synthetic stalled
body data and verify transport cancellation, no retry or session and the
existing generic availability message. They also cover exact scoping and
request body, header and cancellation preservation. A separate Dart 3.14.0
loopback run with the locked HTTP client checked a real stalled response,
no retry or redirect, and an unaffected ordinary request. Signed-device
and hosted verification are separate.

## Suspicious-sign-in evidence (ID 77)

Identity currently throttles requests by source and bounds the shared login
bucket by source and email-derived digest. Its successful password sign-in
history and required login audit are not a failed-attempt detector or a
risk judgement. The deadline above fixes operational error classification,
not suspicious-sign-in detection. The separate [optional repeated-denial
signal](repeated-password-denial-signal.md) adds a narrow operational
observation without new lockouts or externally delivered alerts.
