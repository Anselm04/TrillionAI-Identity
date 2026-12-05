import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/account_mutation_receipt.dart';

void main() {
  test('password change requires an explicit session-revocation receipt', () {
    for (final body in <Map<String, dynamic>>[
      {},
      {'updated': true},
      {'signedOut': true},
      {'updated': true, 'signedOut': false},
      {'updated': 'true', 'signedOut': true},
      {'updated': true, 'signedOut': 'true'},
    ]) {
      expect(confirmedPasswordAndSessionRevocation(body), isFalse);
    }
    expect(
      confirmedPasswordAndSessionRevocation({
        'updated': true,
        'signedOut': true,
      }),
      isTrue,
    );
  });
}
