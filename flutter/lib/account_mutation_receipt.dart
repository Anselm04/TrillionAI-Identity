/// Identity confirms both the provider password update and the server's
/// session-revocation check. A successful HTTP status alone is not a receipt.
bool confirmedPasswordAndSessionRevocation(Map<String, dynamic> body) =>
    identical(body['updated'], true) && identical(body['signedOut'], true);
