# Verify the requesting account before downloading an Identity export

The reference browser now verifies that an export names the active account
captured when the request started and includes the existing Identity export
structure. It rejects empty, wrong-account and incorrectly labelled replies
before creating a browser download. Empty memberships and unconfigured
optional adapters remain valid. The scope metadata still says product
coverage is not verified, so this adds no product-completeness claim.

Reference-first: Supabase Auth MIT `de07a71a7245e11076c5cc385afd6cd55b71ef76`,
`internal/api/user.go` blob `f96b174ef7fcc1df90660aed9eb7ada6858840f8`
derives the returned user from the authenticated provider context. Appwrite
BSD-3-Clause owner reference tree `9aa1f4aef4ad25b0f9d49fd9b309f037bfcab22d`,
`Memberships/XList.php` blob `18b3698ebf7fbb67644ad42a1ba5b010362ec2b7`,
scopes enumeration to an authorised tenant. Identity preserves the API's
caller, paging and audit controls. A browser check is only an extra handoff
guard, not authentication. No upstream code was copied.

The [disposable mounted browser harness](../../web/scripts/qualify-mounted-email-link.mjs)
uses the original scoped export flow. It checks an empty reply, another
synthetic subject, a response completed after cross-tab sign-out, and a
matching export downloaded exactly once. No real account, data, provider or
hosted policy was used. Requirement 121 remains partially qualified.

On the exact candidate tree, the pinned Node typecheck, 131 web tests and
offline build passed. The full mounted Auth/Chromium harness passed with
the wrong-account, missing-body and stale-session checks enabled.
