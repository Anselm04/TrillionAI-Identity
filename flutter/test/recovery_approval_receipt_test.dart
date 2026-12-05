import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/recovery_approval_receipt.dart';

void main() {
  test('recovery actions require confirmed status and exact safe values', () {
    expect(recoveryReceiptStatus(201, 201, '{}'), isTrue);
    expect(recoveryReceiptStatus(201, 200, '{}'), isFalse);
    expect(recoveryReceiptStatus(200, 200, ''), isFalse);
    expect(
      confirmedRecoveryReset({
        'resetRecorded': true,
        'sessionsRevokedAtReset': true,
      }),
      isTrue,
    );
    expect(
      confirmedRecoveryReset({
        'resetRecorded': true,
        'sessionsRevokedAtReset': false,
      }),
      isFalse,
    );
    expect(
      confirmedRecoveryApproval({
        'decision': 'approved',
        'mfaChanged': false,
        'unlockAuthorized': false,
      }),
      isTrue,
    );
    expect(
      confirmedRecoveryAssessment({
        'status': 'independent_review_recorded',
        'independentReviewCount': 1,
        'unlockAuthorized': false,
        'mfaResetAuthorized': false,
      }),
      isFalse,
    );
  });
  test('factor previews require numeric counts and read-only flags', () {
    expect(
      readRecoveryInventory({
        'totpCount': 1,
        'otherFactorCount': 0,
        'mfaChanged': false,
        'unlockAuthorized': false,
      }),
      (totp: 1, other: 0),
    );
    expect(
      readRecoveryInventory({
        'totpCount': -1,
        'otherFactorCount': 0,
        'mfaChanged': false,
        'unlockAuthorized': false,
      }),
      isNull,
    );
  });
}
