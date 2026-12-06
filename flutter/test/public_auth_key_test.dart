import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/public_auth_key.dart';

String fakeJwt(Object payload) {
  final encoded = base64Url
      .encode(utf8.encode(jsonEncode(payload)))
      .replaceAll('=', '');
  return 'fixture.$encoded.signature';
}

void main() {
  test('reference clients recognize secret and legacy privileged keys', () {
    expect(isPrivilegedSupabaseKey('  sb_secret_synthetic_only  '), isTrue);
    for (final role in ['service_role', 'supabase_admin']) {
      expect(isPrivilegedSupabaseKey(fakeJwt({'role': role})), isTrue);
    }
  });

  test('classification does not reject public, legacy anon or opaque keys', () {
    for (final key in [
      'sb_publishable_synthetic_only',
      fakeJwt({'role': 'anon'}),
      fakeJwt(['service_role']),
      'opaque_fixture_key',
      'invalid.!payload.signature',
    ]) {
      expect(isPrivilegedSupabaseKey(key), isFalse);
    }
  });
}
