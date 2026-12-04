import 'package:flutter_test/flutter_test.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:trillionai_identity/email_sign_in_code.dart';

void main() {
  test('ordinary provider denial is neutral and does not expose details', () async {
    final result = await verifyEmailSignInCode(() async {
      throw const AuthApiException('private provider reason', statusCode: '403');
    });
    expect(result.session, isNull);
    expect(result.message, 'Invalid or expired code. Request another email.');
  });

  test('provider throttling tells the person to try again later', () async {
    final result = await verifyEmailSignInCode(() async {
      throw const AuthApiException('private provider reason', statusCode: '429');
    });
    expect(result.session, isNull);
    expect(result.message, 'Too many verification attempts. Try again later.');
  });

  test('outage, malformed result or missing session do not imply a bad code', () async {
    final cases = <Future<AuthResponse> Function()>[
      () async => throw AuthRetryableFetchException(statusCode: '503'),
      () async => throw const FormatException('private parse failure'),
      () async => AuthResponse(),
    ];
    for (final verify in cases) {
      final result = await verifyEmailSignInCode(verify);
      expect(result.session, isNull);
      expect(result.message, 'Verification is temporarily unavailable. Try again later.');
    }
  });

  test('a returned provider session with an access token confirms verification', () async {
    final session = Session(
      accessToken: 'synthetic-only',
      tokenType: 'bearer',
      user: User(id: 'test-only', appMetadata: const {}, userMetadata: const {},
        aud: 'authenticated', createdAt: '2026-12-04T00:00:00Z'),
    );
    final result = await verifyEmailSignInCode(() async => AuthResponse(session: session));
    expect(result.session, same(session));
    expect(result.message, isNull);
  });
}
