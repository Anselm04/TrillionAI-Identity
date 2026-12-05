bool recoveryReceiptStatus(int expected, int status, String body) =>
    (expected == 200 || expected == 201) &&
    status == expected &&
    body.isNotEmpty;

bool confirmedRecoveryAssessment(Map<String, dynamic> value) {
  final reviewers = value['independentReviewCount'];
  return value.length == 4 &&
      value['status'] == 'independent_review_recorded' &&
      reviewers is int &&
      reviewers >= 2 &&
      value['unlockAuthorized'] == false &&
      value['mfaResetAuthorized'] == false;
}

bool confirmedRecoveryApproval(Map<String, dynamic> value) =>
    value.length == 3 &&
    value['decision'] == 'approved' &&
    value['mfaChanged'] == false &&
    value['unlockAuthorized'] == false;

bool confirmedRecoveryReset(Map<String, dynamic> value) =>
    value.length == 2 &&
    value['resetRecorded'] == true &&
    value['sessionsRevokedAtReset'] == true;

({int totp, int other})? readRecoveryInventory(Map<String, dynamic> value) {
  final totp = value['totpCount'], other = value['otherFactorCount'];
  return value.length == 4 &&
          totp is int &&
          totp >= 0 &&
          other is int &&
          other >= 0 &&
          value['mfaChanged'] == false &&
          value['unlockAuthorized'] == false
      ? (totp: totp, other: other)
      : null;
}
