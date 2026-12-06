import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/recorded_password_sign_ins_receipt.dart';

void main() {
  const stamp = '2026-12-05T12:00:00Z';
  final row = {'signed_in_at': stamp};
  Map<String, dynamic> projection(List<Object?> entries) => {
    'source': 'identity_api_password',
    'days': 30,
    'entries': entries,
  };

  test('only completed HTTP 200 confirms empty and populated history', () {
    expect(confirmedRecordedPasswordSignIns(200, projection([])), isEmpty);
    expect(confirmedRecordedPasswordSignIns(200, projection([row])), [
      DateTime.parse(stamp).toLocal(),
    ]);
    for (final status in [202, 204, 206, 503]) {
      expect(confirmedRecordedPasswordSignIns(status, projection([])), isNull);
      expect(
        confirmedRecordedPasswordSignIns(status, projection([row])),
        isNull,
      );
    }
  });

  test(
    'rejects extra metadata and withholds incomplete or malformed lists',
    () {
      for (final data in [
        {...projection([]), 'error': 'unavailable'},
        projection([row, null]),
        projection([
          {...row, 'user_id': 'fixture-only'},
        ]),
        projection([
          {'signed_in_at': 'invalid'},
        ]),
        projection(List.filled(26, row)),
      ]) {
        expect(confirmedRecordedPasswordSignIns(200, data), isNull);
      }
    },
  );
}
