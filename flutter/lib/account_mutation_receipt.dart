/// Identity confirms both the provider password update and the server's
/// session-revocation check. A successful HTTP status alone is not a receipt.
bool confirmedPasswordAndSessionRevocation(Map<String, dynamic> body) =>
    identical(body['updated'], true) && identical(body['signedOut'], true);

/// The server receipt already established remote revocation. An SDK error
/// alone cannot prove whether the prior local auth state was removed.
bool confirmedLocalPasswordSignOut({
  required bool hasSession,
  required bool sdkCompleted,
  required bool signOutObserved,
}) => !hasSession && (sdkCompleted || signOutObserved);
