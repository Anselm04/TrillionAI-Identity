# Reference browser storage and optional tracking boundary (ID 120)

The standalone Identity reference flows use app session storage according
to the browser sign-in preference and keep account communication
preferences on the server. Those are separate from consent to tracking.
The reference app does not load a nonessential cookie or analytics
integration in the flows below; this qualification does not add a
consent banner for a feature that is not present.

The mounted Chromium/disposable Supabase suite observes real response
headers for Set-Cookie, browser cookies, off-origin requests and
external attempts blocked by the test content security policy. It
passed across the exercised password and email-link sign-in, sign-up
confirmation, authenticator prompt, account preferences, export and
sign-out flows. Scoped provider/session browser storage continues to
work. Authentication and browser behavior were not modified.

Reference-first: reviewed the existing Vite reference app policy and
pinned Supabase Auth browser storage behavior through Identity's
[browser session evidence](browser-tab-sync.md). Reference source and
tests are attributable there; no upstream code was copied. The fixture
isolates network requests; it verifies attempts as well as stored
cookies, not production product runtime. Hosts remain responsible for
their own analytics, browser storage and applicable consent. A future
optional integration in Identity needs a separate review and proof
that it is inactive before the applicable consent.
