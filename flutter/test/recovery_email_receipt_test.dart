import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/recovery_email_receipt.dart';

void main() {
  test(
    'public mail does not expose a missing address or a delivery cooldown',
    () {
      expect(neutralRecoveryEmailStatus('404'), isTrue);
      expect(neutralRecoveryEmailStatus('429'), isTrue);
      for (final status in [null, '400', '403', '500', '503']) {
        expect(neutralRecoveryEmailStatus(status), isFalse);
      }
    },
  );
}
