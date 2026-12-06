import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/service_key_receipt.dart';

void main() {
  test('service inventory accepts metadata only and verifies paging', () {
    const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const at = '2026-12-05T00:00:00Z';
    const row = {
      'id': id,
      'name': 'Fixture',
      'secret_hint': 'tai_sk_00000000',
      'scopes': ['identity:service:read'],
      'created_at': at,
      'expires_at': at,
      'revoked_at': null,
      'last_used_at': null,
    };
    const page = {
      'credentials': [row],
      'next_cursor': null,
    };
    expect(readServiceCredentialPage(page, null)?.credentials.length, 1);
    expect(readServiceCredentialPage(page, id), isNull);
    expect(
      readServiceCredentialPage({
        'credentials': [row],
        'next_cursor': id,
      }, null),
      isNull,
    );
    expect(
      readServiceCredentialPage({
        'credentials': [
          {...row, 'unexpected': 'private'},
        ],
        'next_cursor': null,
      }, null),
      isNull,
    );
  });
}
