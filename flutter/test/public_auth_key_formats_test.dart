import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/public_auth_key.dart';

String byRole(String role) =>
    'fixture.${base64Url.encode(utf8.encode(jsonEncode({'role': role}))).replaceAll('=', '')}.unsigned';

void main() {
  test('only documented browser-safe shapes are public', () {
    for (final key in ['sb_publishable_fixture', byRole('anon')]) {
      expect(classifySupabaseClientKey(key), SupabaseClientKeyKind.publicKey);
    }
    for (final key in [
      'sb_secret_fixture',
      byRole('service_role'),
      byRole('supabase_admin'),
    ]) {
      expect(classifySupabaseClientKey(key), SupabaseClientKeyKind.privileged);
    }
    for (final key in [
      'unknown-synthetic-marker',
      'sb_publishable_',
      ' sb_publishable_fixture',
      byRole('authenticated'),
    ]) {
      expect(classifySupabaseClientKey(key), SupabaseClientKeyKind.unsupported);
    }
  });
}
