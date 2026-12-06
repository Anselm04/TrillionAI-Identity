# Reference Flutter scoped sign-out confirmation (IDs 45, 46)

The reference Flutter actions for other-device and all-device sign-out
now use Identity's audited sign-out API. The request is bound to the
login session that opened its confirmation dialog. The app checks the
returned scope; a response for a different scope is not success. Other
sessions can be signed out without clearing this device. For global
sign-out, the app only attempts local clearing after confirmed server
sign-out and does not clear a replacement login.

Single-session revocation and inventory reads also stay bound to the
original session and operation. An authenticated user who changes
sessions while the dialog or request is open cannot apply a stale action
to the new session. Local storage cleanup failure is distinct from
confirmed server sign-out.

The native contract tests cover other-session confirmation, a late
global receipt, scope mismatch, and unconfirmed local clearing. The
disposable Identity API already qualifies the three provider scopes.
Signed-device and live cross-device behavior remain separate.
