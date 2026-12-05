# Verify Flutter application registry receipts

The Flutter reference now requires the existing 201 response to match
the posted application label, type, and callback list, and the existing
204 response to confirm revocation. It refuses malformed private registry
pages and shows a refresh instruction when a result cannot be verified.
Requests and resulting controls remain tied to the captured signed-in
session. Successful local registration is not a proof of provider
provisioning.

Reference-first: the [browser registry review](web-developer-client-receipts.md)
records the exact MIT provider reference for confidential client metadata.
The Flutter checks use Identity's actual existing return contracts, not
a copied provider implementation. The backend remains the authorization
authority. Standalone Dart 3.7.2 verified the pure response checks, and
the pinned Flutter unit fixture is required in CI. No live app,
credential or hosted deployment was used.
