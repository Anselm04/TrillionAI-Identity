import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:trillionai_identity/trillionai_identity.dart';

void main() {
  test('delegates password sign-in and preserves password whitespace', () async {
    final provider = SupabaseClient(
      'https://identity.example',
      'public-key',
      httpClient: MockClient((request) async {
        expect(request.url.path, '/auth/v1/token');
        expect(request.url.queryParameters['grant_type'], 'password');
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        expect(body['email'], 'person@example.com');
        expect(body['password'], ' password with spaces ');
        return http.Response(
          '{"msg":"Invalid login credentials","code":"invalid_credentials"}',
          400,
          headers: {'content-type': 'application/json'},
        );
      }),
    );
    addTearDown(provider.dispose);
    final auth = IdentityAuth(supabase: provider);
    await expectLater(
      auth.signIn(' person@example.com ', ' password with spaces '),
      throwsA(isA<AuthException>()),
    );
  });

  test('does not disclose account state in password sign-in errors', () async {
    for (final providerError in [
      {'status': 400, 'code': 'invalid_credentials', 'msg': 'Unknown user'},
      {'status': 403, 'code': 'email_not_confirmed', 'msg': 'Email unconfirmed'},
    ]) {
      final provider = SupabaseClient(
        'https://identity.example',
        'public-key',
        httpClient: MockClient((_) async => http.Response(
          jsonEncode(providerError), providerError['status'] as int,
          headers: {'content-type': 'application/json'},
        )),
      );
      addTearDown(provider.dispose);
      await expectLater(
        IdentityAuth(supabase: provider).signIn('person@example.com', 'example'),
        throwsA(isA<AuthException>().having((error) => error.message, 'message',
          'Unable to sign in. Check your credentials and email verification.')),
      );
    }
  });

  test('requires a current recovery event before changing a password', () async {
    final provider = SupabaseClient(
      'https://identity.example',
      'public-key',
      httpClient: MockClient((_) async => throw StateError('Unexpected request')),
    );
    addTearDown(provider.dispose);
    final auth = IdentityAuth(supabase: provider);
    await expectLater(
      auth.completeRecovery(
        const AuthState(AuthChangeEvent.passwordRecovery, null),
        'new-long-password',
        'new-long-password',
      ),
      throwsStateError,
    );
  });
}
