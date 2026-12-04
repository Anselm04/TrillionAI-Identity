# Neutral email registration replies (ID-011, ID-021)

The product registration API keeps the same accepted receipt for an
eligible attempt and an account-specific duplicate or delivery cooldown
from Auth. The reference web and Flutter forms likewise show the same
conditional next step. They do not claim to have created or verified
an account. Provider error messages are not shown on these forms.
An unrelated outage or request-wide throttle still gives retry guidance.

No public account-existence lookup was added. This does not certify
the raw provider SDK network traffic, provider-level timing, hosted
configuration or actual mail. Those are separate acceptance boundaries.
The same provider still owns email verification, the original identity
and its credentials.

## Evidence

The existing disposable signup/resend fixture has an explicit
registration-privacy mode:

```sh
bash scripts/qualify-email-change-loopback.sh --include-registration-neutral-error
```

With the reviewed local PostgreSQL, PostgREST, Mailpit, Auth and built
Identity API, the provider produced its explicit duplicate result on
a confirmed synthetic account. The Identity API nevertheless returned
the same neutral receipt as for the first attempt. The original
credential and principal still worked and the repeat attempt made no
replacement. The same fixture confirmed normal email delivery,
cooldown, resend and verification. No phone provider, SMS or real
account was used.

Reference: Supabase Auth `de07a71a7245e11076c5cc385afd6cd55b71ef76`, MIT,
`internal/api/signup.go` blob `7399723da1b9dc64397089d81a1bcb3d6bb7a12c`
and `internal/api/apierrors/errorcode.go` blob
`d425811233d9a9fc45b657263390f6d35ffc8d08`. These identify the
provider's configured duplicate branch and exact error classification.
[Commercial use](https://supabase.com/customers/shotgun). No upstream
source was copied.
