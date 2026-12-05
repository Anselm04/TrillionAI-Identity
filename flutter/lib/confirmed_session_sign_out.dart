enum ConfirmedSessionSignOut {
  superseded,
  otherSessions,
  allSessions,
  serverConfirmedLocalUnconfirmed,
}

/// This UI coordinator cannot authorize a revocation. Its caller must
/// bind [request] and [clearLocal] to the already verified current session.
Future<ConfirmedSessionSignOut> confirmScopedSessionSignOut({
  required String scope,
  required bool Function() isCurrent,
  required Future<Map<String, dynamic>> Function(String) request,
  required Future<void> Function() clearLocal,
}) async {
  if (scope != 'others' && scope != 'global') {
    throw const FormatException('Unexpected sign-out scope.');
  }
  if (!isCurrent()) return ConfirmedSessionSignOut.superseded;
  final receipt = await request(scope);
  if (!isCurrent()) return ConfirmedSessionSignOut.superseded;
  if (receipt['scope'] != scope) {
    throw StateError('The requested sign-out could not be confirmed.');
  }
  if (scope == 'others') return ConfirmedSessionSignOut.otherSessions;

  try {
    await clearLocal();
    return ConfirmedSessionSignOut.allSessions;
  } catch (_) {
    return ConfirmedSessionSignOut.serverConfirmedLocalUnconfirmed;
  }
}
