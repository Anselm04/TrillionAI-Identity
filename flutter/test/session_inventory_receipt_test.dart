import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/session_inventory_receipt.dart';

void main() {
  const current = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const other = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const row = {
    'id': current,
    'created_at': null,
    'updated_at': '2026-12-01T00:00:00+00:00',
    'current_session': true,
  };
  const peer = {
    'id': other,
    'created_at': null,
    'updated_at': null,
    'current_session': false,
    'last_refreshed_at': null,
    'session_kind': 'connected_application',
  };
  test(
    'inventory requires exactly one matching active session and known projection',
    () {
      expect(
        readSessionInventory({
          'sessions': [row, peer],
        }, current),
        [row, peer],
      );
      for (final rows in [
        <Map<String, dynamic>>[],
        [peer],
        [row, row],
        [
          {...row, 'id': other},
        ],
        [
          row,
          {...peer, 'current_session': true},
        ],
        [
          row,
          {...peer, 'raw_metadata': 'not-part-of-contract'},
        ],
        [
          row,
          {...peer, 'created_at': 'invalid'},
        ],
      ]) {
        expect(readSessionInventory({'sessions': rows}, current), isNull);
      }
    },
  );
  test('only the exact bodyless revocation response confirms success', () {
    expect(sessionRevocationConfirmed(204, ''), isTrue);
    expect(sessionRevocationConfirmed(200, '{}'), isFalse);
    expect(sessionRevocationConfirmed(202, ''), isFalse);
    expect(sessionRevocationConfirmed(204, 'unexpected'), isFalse);
  });
}
