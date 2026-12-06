# Recorded Identity API password sign-ins (requirement 86)

The web and Flutter reference screens can request recent, recorded password
sign-ins handled by Identity's own API. The response contains only timestamps:
up to 25 from the last 30 days, ordered newest first. An empty list means this
source recorded none in that window, not that nobody signed in. The window
does not change database retention or add data collection.

The API gets the user and current session from its existing verified-account
authorization. Its private database function checks that session again
against the requested account and projects only the existing `login` records
for that account. The response is not cached. Both reference screens bind the
result to the current session and remove it on sign-out or account switch.
The read has a four-second database deadline. An unavailable or malformed
response never becomes an empty history, and a revoked session stays distinct.
The API also requires a final HTTP 200 from its PostgREST RPC: partial,
deferred, or bodyless replies cannot be translated into a completed list
or a revoked-session result.
The web and Flutter references accept only a final HTTP 200 with the bounded date-only
envelope. A partial response clears the old list and is shown as unavailable,
not as an empty history. This does not change what the server records.
There is no exposure of raw audit payloads, IP addresses, browser details,
provider identifiers, or another account's data.

This is intentionally **not** full provider sign-in history. Direct SDK
password sign-ins, passkeys, email links and codes, OAuth, and other product
or provider flows are not included in this source. Hosted provider coverage
and signed-device product integration remain unqualified.

## Reference and verification

At Identity baseline `2b2c0eb3f3e5ef51a458248c1ed2a8f62a06934d`, inspected
pinned [Supabase Auth token issuance](https://github.com/supabase/auth/blob/de07a71a7245e11076c5cc385afd6cd55b71ef76/internal/api/token.go)
(blob `2ce8ddc4c16df482dcda6b43f4c9c8e65a358b35`),
[verification](https://github.com/supabase/auth/blob/de07a71a7245e11076c5cc385afd6cd55b71ef76/internal/api/verify.go)
(blob `90708b9efd374de55dca7c11c6e0727f8bd12afd`) and
[audit data model](https://github.com/supabase/auth/blob/de07a71a7245e11076c5cc385afd6cd55b71ef76/internal/models/audit_log_entry.go)
(blob `bf4f2754314a32c2bf06db90c1af1298294408b1`, MIT).
The provider action is broader than the Identity API boundary; its raw audit
model also carries additional private information and database recording is
configurable. This slice instead reuses the current verified session pattern and
existing Identity completion audit without copying upstream code.
[Supabase commercial evidence](https://supabase.com/customers/shotgun) is already
documented in the project.

- Disposable PostgreSQL: bounded date-only projection, cross-account/expired/
  revoked-session denial, trusted role privileges, time window and empty result.
- `bash scripts/qualify-email-change-loopback.sh --include-api-sessions`:
  real disposable Auth and API, only the caller's recorded password events and
  revoked-session denial; direct Auth sign-in does not appear in this view.
- `bash scripts/qualify-email-change-loopback.sh --include-mounted-magic-link`:
  browser loads the empty view, refreshes after an actual recorded password
  sign-in, distinguishes an unavailable refresh from an empty result, and
  hides the data on sign-out.
- The Flutter GitHub job executes a network-free refresh/same-session widget
  regression. No signed device, provider log retention, or deployment tested.

### Accessible refresh feedback

The existing reference status components remain mounted within this
panel before its first request. They present loading, unavailable,
empty or loaded-count feedback without moving focus or placing sign-in
timestamps in the announcement. The mounted Chromium check confirms
the original status region survives empty, populated and failed
refreshes. The Flutter widget regression checks the stable status
widget and preserves replacement-session behavior. This is DOM and
Flutter widget evidence, not a physical screen-reader qualification.
