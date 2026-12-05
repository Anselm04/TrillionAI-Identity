# Deadline for authenticated Flutter requests (ID 129)

The embedded Flutter client applies one 30-second deadline across
authenticated request headers and the complete response body. On
timeout it signals cancellation to the HTTP transport. It never
retries a request; for an uncertain write it asks the user to check
state before retrying. Existing HTTPS, redirect and session checks
remain unchanged, and this does not change the public email route.

Reference-first: inspected BSD-3-Clause Dart `http` v1.6.0, exact
pub archive SHA-256
`87721a4a50b19c7f1d49001e51409bddc46303966ce89a65af4f4e6004896412`.
`lib/src/request.dart`, `io_client.dart`, `browser_client.dart`
and `base_request.dart` implement the abortable request contract.
Uses the existing locked dependency and raises its explicit lower
bound to the supported version, with no upstream source copied.
The Flutter test fixture covers no headers, a stalled body and
a complete response. Installation and real devices remain separate.
