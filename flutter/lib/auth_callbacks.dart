/// Product-owned HTTPS app links for Supabase Auth callbacks.
class AuthCallbacks {
  AuthCallbacks({required String verificationUrl, required String recoveryUrl})
    : verificationUrl = validateAuthCallbackUrl(verificationUrl),
      recoveryUrl = validateAuthCallbackUrl(recoveryUrl);

  final String verificationUrl;
  final String recoveryUrl;

}

String validateAuthCallbackUrl(String value) {
  final uri = Uri.tryParse(value);
  if (uri == null ||
      uri.scheme != 'https' ||
      !uri.hasAuthority ||
      uri.host.isEmpty ||
      uri.userInfo.isNotEmpty ||
      uri.authority.contains('@') ||
      uri.hasQuery ||
      uri.hasFragment ||
      !uri.hasAbsolutePath ||
      uri.path == '/' ||
      uri.toString() != value ||
      RegExp(r'[\s\\*]').hasMatch(value)) {
    throw ArgumentError('Use an exact HTTPS app link without query parameters.');
  }
  return uri.toString();
}

/// A reference release must not inherit an unspecified provider callback
/// or fall back to the legacy development redirect.
AuthCallbacks? referenceAuthCallbacks({
  required String verificationUrl,
  required String recoveryUrl,
  required bool debugBuild,
}) {
  if (verificationUrl.isEmpty && recoveryUrl.isEmpty && debugBuild) return null;
  return AuthCallbacks(verificationUrl: verificationUrl, recoveryUrl: recoveryUrl);
}
