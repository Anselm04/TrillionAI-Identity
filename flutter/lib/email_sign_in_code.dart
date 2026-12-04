import 'package:supabase_flutter/supabase_flutter.dart';

const _unavailable = 'Verification is temporarily unavailable. Try again later.';

/// Reference UI feedback only. Supabase owns code verification and issuance.
Future<({Session? session, String? message})> verifyEmailSignInCode(
  Future<AuthResponse> Function() verify,
) async {
  try {
    final session = (await verify()).session;
    if (session == null || session.accessToken.isEmpty) {
      return (session: null, message: _unavailable);
    }
    return (session: session, message: null);
  } on AuthException catch (error) {
    final status = int.tryParse(error.statusCode ?? '');
    if (status == 429) {
      return (session: null, message: 'Too many verification attempts. Try again later.');
    }
    if (status != null && status >= 400 && status < 500) {
      return (session: null, message: 'Invalid or expired code. Request another email.');
    }
    return (session: null, message: _unavailable);
  } catch (_) {
    return (session: null, message: _unavailable);
  }
}
