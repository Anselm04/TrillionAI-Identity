/// Product-owned HTTPS app links for Supabase Auth callbacks.
class AuthCallbacks {
  AuthCallbacks({required String verificationUrl, required String recoveryUrl})
    : verificationUrl = _validatedUrl(verificationUrl),
      recoveryUrl = _validatedUrl(recoveryUrl);

  final String verificationUrl;
  final String recoveryUrl;

  static String _validatedUrl(String value) {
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
}
