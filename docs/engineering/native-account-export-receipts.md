# Verify the requesting account before copying an Identity export

The reference Flutter app validates the authenticated export receipt
against the captured account before writing private data to the clipboard.
It rejects empty, malformed and wrong-account responses and tells the user
nothing was copied. The existing separate clipboard consent and session
continuity checks remain in force. Valid empty memberships and configured
or unconfigured optional adapters remain supported. An Identity export is
not certified to cover host products.

Reference-first: the [browser export evidence](web-account-export-receipts.md)
records the inspected Supabase Auth MIT user response and Appwrite
BSD-3-Clause tenant scope. Supabase Auth `de07a71a7245e11076c5cc385afd6cd55b71ef76`,
`internal/api/user.go` blob `f96b174ef7fcc1df90660aed9eb7ada6858840f8`,
derives the returned account from authenticated provider context.
Identity Flutter checks its own API export subject; no upstream code is
copied and server authorization remains the authority.

Standalone Dart 3.7.2 verified the receipt helper and parsed the touched
source. Pinned Flutter CI runs the synthetic export regression. No real
data, clipboard, signed device or hosted provider was used.
