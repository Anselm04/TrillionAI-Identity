# Native password change and local sign-out outcomes

A successful authenticated password update has separate remote and local
outcomes. Identity's API already proves the password update and scoped
provider-session revocation in its complete reply. Flutter now reports
an explicit prior-session warning for the partial server result, separately
checks local cleanup before reporting full success, and discards an
operation's result after a replacement sign-in. It clears password fields
after a known mutation without automatically sending another update.

Inspected the pinned MIT GoTrue Dart package 2.27.3, client source
`lib/src/gotrue_client.dart` blob `efc6a6696ace424c871828c2b68cf36730a1a6db`.
Local sign-out removes local state and can emit the sign-out event before
a remote request returns. Identity's already verified server receipt
allows the UI to use cleared local state with an SDK completion or the
observed local event; a thrown request alone does not mean success.
No provider code was copied. Recovery link behavior and server authority
are unchanged.

Standalone Dart 3.7.2 checked all four decisive local-state combinations
and parsed the touched source. The pinned Flutter unit fixture covers the
same partial result cases; GitHub verification is required. No live
credential, storage, signed device or provider was used.
