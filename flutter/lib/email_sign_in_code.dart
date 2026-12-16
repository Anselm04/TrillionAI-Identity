import 'package:supabase_flutter/supabase_flutter.dart';

const _unavailable = 'Verification is temporarily unavailable. Try again later.';
const _rejected = 'Invalid or expired code. Request another email.';
final _emailCodeInFlight = <String>{};

/// Six to ten digits, matching the provider templates. Nothing else is sent.
bool emailSignInCodeShape(String value) =>
    RegExp(r'^[0-9]{6,10}$').hasMatch(value.trim());

/// Reference UI feedback only. Supabase owns code verification and issuance.
/// Pass [email] so a second attempt for that address waits until the first returns.
Future<({Session? session, String? message})> verifyEmailSignInCode(
  Future<AuthResponse> Function() verify, {
  String? email,
}) async {
  final key = email?.trim().toLowerCase();
  if (key != null && key.isNotEmpty) {
    if (!_emailCodeInFlight.add(key)) {
      return (session: null, message: 'Email code verification is already in progress.');
    }
  }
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
      return (session: null, message: _rejected);
    }
    return (session: null, message: _unavailable);
  } catch (_) {
    return (session: null, message: _unavailable);
  } finally {
    if (key != null && key.isNotEmpty) _emailCodeInFlight.remove(key);
  }
}
