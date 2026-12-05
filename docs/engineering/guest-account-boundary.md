# Guest credentials are not permanent Identity sessions (ID 9)

The reference Identity API requires a verified account for protected
account actions. After Supabase verifies the bearer, Identity now rejects
a provider guest-session claim or anonymous-user flag before reading
account authorization. Its token refresh check also withholds a guest
credential. A provider-side account update does not turn the original
guest token into permanent authorization. Old non-guest test and provider
tokens without the optional flag retain the existing verified-contact,
role, session, and MFA rules.

Pinned MIT Supabase Auth
`de07a71a7245e11076c5cc385afd6cd55b71ef76` sets `is_anonymous` in its
signed claims (`internal/tokens/service.go`, blob
`6cf445cf119011a036cf8e3166329918aa91cceb`) and owns user transitions
(`internal/api/user.go`, blob `f96b174ef7fcc1df90660aed9eb7ada6858840f8`).
Identity never trusts the flag for granting access without provider
verification and does not create or convert guest accounts here.

The synthetic route test verifies the guest flag is denied before
session/role authorization; the refresh tests distinguish explicit
permanent, anonymous, malformed and supported legacy claims. Optional
guest creation and verified conversion remain separate. No provider
configuration or customer data was changed.

## Actual disposable provider check

`scripts/qualify-email-change-loopback.sh --qualify-api-guest-boundary`
enables anonymous sign-in on the disposable provider only. Its actual
guest credential is refused both at the protected account endpoint and
when requesting Identity renewal. A different verified test customer
still reaches their own account as a customer, and no hosted setting
or account is used. This does not create a runtime signup option or
qualify guest conversion.

### Verified conversion in the same disposable provider

The fixture separately uses the pinned provider's email-and-password
update and email confirmation on a synthetic guest. Pending confirmation
does not authorize account access. After the provider confirms the new
mailbox through the existing PKCE callback, the new permanent credential
belongs to the same account ID and reaches only its normal customer
access. This is provider-path evidence, not an embedded signup or
conversion UI/API, hosted activation, or product qualification.

### Password credential issuance

The Identity HTTP password endpoint also withholds a provider response
that is marked as a guest credential. A generic credential denial
contains no tokens and does not write a successful-login audit for
that response. Normal verified permanent credentials still return
only after the required audit write. The focused synthetic HTTP
contract checks both outcomes; real provider activation is unchanged.
