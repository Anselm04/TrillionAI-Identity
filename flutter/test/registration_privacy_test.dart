import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:trillionai_identity/trillionai_identity.dart';

void main() {
  test('email registration replies stay neutral for account-specific provider outcomes', () async {
    var code = 'user_already_exists';
    var status = 422;
    final provider = SupabaseClient(
      'https://identity.example',
      'public-key',
      authOptions: const AuthClientOptions(authFlowType: AuthFlowType.implicit),
      httpClient: MockClient((request) async {
        expect(request.url.path, '/auth/v1/signup');
        return http.Response(jsonEncode({
          'error_code': code,
          'msg': 'synthetic private provider detail',
        }), status, headers: {'content-type': 'application/json'});
      }),
    );
    addTearDown(provider.dispose);
    final auth = IdentityAuth(supabase: provider);
    Future<AuthResponse> register() => auth.register(
      'person@example.test', 'Synthetic-pass-73!', 'Synthetic-pass-73!',
    );
    final duplicate = await register();
    expect(duplicate.session, isNull);
    expect(duplicate.user, isNull);

    code = 'over_email_send_rate_limit';
    status = 429;
    expect((await register()).session, isNull);

    code = 'over_request_rate_limit';
    await expectLater(register(), throwsA(isA<AuthException>()
        .having((error) => error.message, 'message', 'Too many requests. Try again later.')));
    code = 'weak_password';
    status = 422;
    await expectLater(register(), throwsA(isA<AuthException>()
        .having((error) => error.message, 'message', 'Choose a stronger password.')));
    code = 'unexpected_failure';
    status = 503;
    await expectLater(register(), throwsA(isA<AuthException>()
        .having((error) => error.message, 'message', 'Registration unavailable. Try again later.')));
    expect(provider.auth.currentSession, isNull);
  });
}
