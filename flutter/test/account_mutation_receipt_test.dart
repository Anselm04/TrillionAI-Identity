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
  test(
    'local sign-out is uncertain without cleared state and positive evidence',
    () {
      expect(
        confirmedLocalPasswordSignOut(
          hasSession: false,
          sdkCompleted: false,
          signOutObserved: false,
        ),
        isFalse,
      );
      expect(
        confirmedLocalPasswordSignOut(
          hasSession: true,
          sdkCompleted: true,
          signOutObserved: true,
        ),
        isFalse,
      );
      expect(
        confirmedLocalPasswordSignOut(
          hasSession: false,
          sdkCompleted: true,
          signOutObserved: false,
        ),
        isTrue,
      );
      expect(
        confirmedLocalPasswordSignOut(
          hasSession: false,
          sdkCompleted: false,
          signOutObserved: true,
        ),
        isTrue,
      );
    },
  );
}
