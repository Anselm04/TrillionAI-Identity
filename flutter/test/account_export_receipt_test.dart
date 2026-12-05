import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/account_export_receipt.dart';

void main() {
  test('only a complete matching-account export can reach the clipboard', () {
    const subject = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    final valid = <String, dynamic>{
      'account': {'id': subject},
      'profile': <String, dynamic>{},
      'communication_preferences': {'optional_email_updates': false},
      'policy_receipts': [],
      'memberships': [],
      'app': <String, dynamic>{},
      'export_scope': {
        'account_records': 'identity',
        'additional_records': 'not_configured',
        'product_coverage': 'not_verified',
      },
    };
    expect(receivedOwnAccountExport(valid, subject), isTrue);
    for (final data in [
      <String, dynamic>{},
      {
        ...valid,
        'account': {'id': 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'},
      },
      {...valid, 'policy_receipts': {}},
      {
        ...valid,
        'communication_preferences': {'optional_email_updates': 'no'},
      },
      {
        ...valid,
        'export_scope': {'product_coverage': 'verified'},
      },
    ]) {
      expect(receivedOwnAccountExport(data, subject), isFalse);
    }
  });
}
