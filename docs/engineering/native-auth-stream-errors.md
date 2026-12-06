# Flutter authentication stream errors (37)

[Supabase's Flutter auth event documentation](https://supabase.com/docs/reference/dart/auth-onauthstatechange)
describes stream errors during network failures such as offline token
renewal, and the need to handle them rather than leave an unhandled Dart
exception. Identity's reference screen now handles that case without
logging provider details, treating the error as sign-out, or producing a
new session event.

A transient failure invalidates pending MFA/account-authorization
presentation checks. Ordinary account controls stay hidden until another
verified check. The SDK still owns the session, refresh, and actual
sign-out. The subscription stays active and accepts events after an
error. These UI changes grant no authorization and change no server or
provider policy.

Focused Dart regression delivers an error between two ordinary events and
checks that only a generic unavailable notification is observed, followed
by the next ordinary event. This is not a signed-device or configured
provider outage qualification.
