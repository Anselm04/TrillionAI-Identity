/// Host-owned challenge actions for the Identity SDK and reference screen.
enum IdentityCaptchaAction {
  signIn, signUp, resendVerification, passwordRecovery, emailCode, smsCode,
  saml, passkey, changePassword, deleteAccount,
}

typedef RequestIdentityCaptcha = Future<String> Function(IdentityCaptchaAction action);

final _whitespace = RegExp(r'\s');

/// Resolve an optional fresh proof without exposing challenge diagnostics.
Future<String?> identityCaptchaToken(
  RequestIdentityCaptcha? request, IdentityCaptchaAction action,
) async {
  if (request == null) return null;
  try {
    final token = await request(action);
    if (token.isNotEmpty && token.length <= 8192 && !_whitespace.hasMatch(token)) {
      return token;
    }
  } catch (_) {
    // Host diagnostics can include the proof or site configuration.
  }
  throw StateError('Unable to complete the security challenge. Try again.');
}
